import { sql, and, or, type SQL } from "drizzle-orm";
import { InputError } from "./errors";
import { ATTRIBUTE_TYPE_COLUMN_MAP, type AttributeType } from "@crm/shared";
import type { FilterCondition, FilterGroup, SortConfig } from "@crm/shared";

interface AttributeInfo {
  id: string;
  slug: string;
  type: AttributeType;
}

/** Makes % and _ in a search match only themselves. */
export function escapeLike(text: string) {
  return text.replace(/[\\%_]/g, "\\$&");
}

const NUMBER_TYPES: AttributeType[] = ["number", "rating", "currency"];

/** The stored value as something that can be compared: money by amount, a name or address as text. */
function comparable(type: AttributeType): SQL {
  if (type === "currency") return sql`(rv.json_value->>'amount')::numeric`;
  const column = ATTRIBUTE_TYPE_COLUMN_MAP[type];
  if (column === "json_value") {
    return sql`(SELECT string_agg(part.value, ' ') FROM jsonb_each_text(rv.json_value) AS part)`;
  }
  return sql`rv.${sql.raw(column)}`;
}

/** The value a person typed, checked and given the right type. */
function operand(type: AttributeType, value: unknown): SQL {
  if (NUMBER_TYPES.includes(type)) {
    const n = Number(value);
    if (value === "" || value === null || value === undefined || !Number.isFinite(n)) throw new InputError("The filter needs a number");
    return sql`${String(n)}::numeric`;
  }
  const column = ATTRIBUTE_TYPE_COLUMN_MAP[type];
  if (column === "boolean_value") return sql`${String(value) === "true"}::boolean`;
  if (column === "date_value" || column === "timestamp_value") {
    if (Number.isNaN(new Date(String(value)).getTime())) throw new InputError("The filter needs a date");
    return column === "date_value" ? sql`${String(value)}::date` : sql`${String(value)}::timestamp`;
  }
  return sql`${String(value ?? "")}::text`;
}

/**
 * Build a SQL WHERE clause that filters records by joining record_values.
 * Returns a subquery condition: records.id IN (SELECT record_id FROM record_values WHERE ...)
 */
export function buildFilterSQL(
  filter: FilterGroup,
  attrMap: Map<string, AttributeInfo>
): SQL | undefined {
  if (!Array.isArray(filter.conditions) || filter.conditions.length === 0) return undefined;

  const parts: (SQL | undefined)[] = filter.conditions.map((cond) => {
    if ("operator" in cond && "conditions" in cond) {
      // Nested group
      return buildFilterSQL(cond as FilterGroup, attrMap);
    }
    return buildConditionSQL(cond as FilterCondition, attrMap);
  });

  const validParts = parts.filter((p): p is SQL => p !== undefined);
  if (validParts.length === 0) return undefined;
  if (validParts.length === 1) return validParts[0];

  return filter.operator === "and" ? and(...validParts) : or(...validParts);
}

function buildConditionSQL(
  cond: FilterCondition,
  attrMap: Map<string, AttributeInfo>
): SQL | undefined {
  const attr = attrMap.get(cond.attribute);
  if (!attr) throw new InputError(`Unknown field: ${cond.attribute}`);

  const colName = ATTRIBUTE_TYPE_COLUMN_MAP[attr.type];
  const attrId = attr.id;

  // For is_empty / is_not_empty, check existence
  if (cond.operator === "is_empty") {
    return sql`NOT EXISTS (
      SELECT 1 FROM record_values rv
      WHERE rv.record_id = records.id
        AND rv.attribute_id = ${attrId}
        AND rv.${sql.raw(colName)} IS NOT NULL
    )`;
  }

  if (cond.operator === "is_not_empty") {
    return sql`EXISTS (
      SELECT 1 FROM record_values rv
      WHERE rv.record_id = records.id
        AND rv.attribute_id = ${attrId}
        AND rv.${sql.raw(colName)} IS NOT NULL
    )`;
  }

  const { type } = attr;
  const left = comparable(type);
  const text = () => escapeLike(String(cond.value ?? ""));
  const list = () => {
    const values = Array.isArray(cond.value) ? cond.value : [cond.value];
    if (values.length === 0) throw new InputError("The filter needs at least one value");
    return sql.join(values.map((v) => operand(type, v)), sql`, `);
  };
  const matches = (test: SQL) => sql`EXISTS (
    SELECT 1 FROM record_values rv
    WHERE rv.record_id = records.id AND rv.attribute_id = ${attrId} AND ${test}
  )`;

  // "is not" also has to find the records in which the field is empty
  switch (cond.operator) {
    case "equals":
      return matches(sql`${left} = ${operand(type, cond.value)}`);
    case "not_equals":
      return sql`NOT ${matches(sql`${left} = ${operand(type, cond.value)}`)}`;
    case "contains":
      return matches(sql`${left}::text ILIKE ${`%${text()}%`}`);
    case "not_contains":
      return sql`NOT ${matches(sql`${left}::text ILIKE ${`%${text()}%`}`)}`;
    case "starts_with":
      return matches(sql`${left}::text ILIKE ${`${text()}%`}`);
    case "ends_with":
      return matches(sql`${left}::text ILIKE ${`%${text()}`}`);
    case "greater_than":
      return matches(sql`${left} > ${operand(type, cond.value)}`);
    case "less_than":
      return matches(sql`${left} < ${operand(type, cond.value)}`);
    case "greater_than_or_equals":
      return matches(sql`${left} >= ${operand(type, cond.value)}`);
    case "less_than_or_equals":
      return matches(sql`${left} <= ${operand(type, cond.value)}`);
    case "in":
      return matches(sql`${left} IN (${list()})`);
    case "not_in":
      return sql`NOT ${matches(sql`${left} IN (${list()})`)}`;
    default:
      throw new InputError("Unknown filter");
  }
}

/**
 * Build ORDER BY expressions for sorting by attribute values.
 * Returns an array of SQL expressions suitable for Drizzle's .orderBy(...exprs).
 */
export function buildSortExpressions(
  sorts: SortConfig[],
  attrMap: Map<string, AttributeInfo>
): SQL[] {
  if (!sorts || sorts.length === 0) return [];

  const parts: SQL[] = [];

  for (const sort of sorts) {
    const attr = attrMap.get(sort.attribute);
    if (!attr) continue;

    const dir = sort.direction === "desc" ? sql`DESC` : sql`ASC`;

    parts.push(
      sql`(SELECT ${comparable(attr.type)} FROM record_values rv WHERE rv.record_id = records.id AND rv.attribute_id = ${attr.id} ORDER BY rv.sort_order LIMIT 1) ${dir} NULLS LAST`
    );
  }

  return parts;
}

// Re-export client-safe utilities
export { getOperatorsForType, OPERATOR_LABELS } from "./filter-utils";
