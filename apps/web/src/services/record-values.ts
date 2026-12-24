import { ATTRIBUTE_TYPE_COLUMN_MAP, type AttributeType } from "@crm/shared";
import { InputError } from "@/lib/errors";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function dateOrThrow(value: unknown, title: string): Date {
  const date = value instanceof Date ? value : new Date(typeof value === "string" || typeof value === "number" ? value : NaN);
  if (Number.isNaN(date.getTime())) throw new InputError(`${title}: this is not a valid date`);
  return date;
}

function isRealDay(day: string) {
  const date = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(day);
}

/** Checks one value and turns it into what the database stores. Throws a readable error. */
export function cleanValue(type: AttributeType, title: string, value: unknown): unknown {
  switch (ATTRIBUTE_TYPE_COLUMN_MAP[type]) {
    case "text_value": {
      if (typeof value !== "string" && typeof value !== "number") throw new InputError(`${title} must be text`);
      const text = String(value).trim();
      if (type === "email_address") {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) throw new InputError(`${title}: "${text}" is not an email address`);
        return text.toLowerCase();
      }
      return type === "domain" ? text.toLowerCase() : text;
    }
    case "number_value": {
      const n = typeof value === "string" && value.trim() === "" ? NaN : Number(value);
      if (!Number.isFinite(n) || typeof value === "boolean") throw new InputError(`${title} must be a number`);
      return n;
    }
    case "date_value": {
      if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)) {
        const day = value.slice(0, 10);
        if (!isRealDay(day)) throw new InputError(`${title}: this is not a valid date`);
        return day;
      }
      return dateOrThrow(value, title).toISOString().slice(0, 10);
    }
    case "timestamp_value":
      return dateOrThrow(value, title);
    case "boolean_value":
      if (typeof value !== "boolean") throw new InputError(`${title} must be yes or no`);
      return value;
    case "json_value": {
      if (type === "personal_name" && typeof value === "string") {
        const [firstName, ...rest] = value.trim().split(/\s+/);
        return { firstName, lastName: rest.join(" "), fullName: value.trim() };
      }
      if (type === "currency") {
        const money = typeof value === "object" && value ? (value as { amount?: unknown; currency?: unknown }) : { amount: value };
        const amount = Number(money.amount);
        if (money.amount === null || money.amount === "" || !Number.isFinite(amount)) throw new InputError(`${title} must be an amount`);
        return { amount, currency: typeof money.currency === "string" && money.currency ? money.currency : "USD" };
      }
      if (typeof value !== "object" || value === null) throw new InputError(`${title} has the wrong format`);
      return value;
    }
    case "referenced_record_id": {
      const id = typeof value === "object" && value ? (value as { id?: unknown }).id : value;
      if (typeof id !== "string" || !UUID.test(id)) throw new InputError(`${title} must point to a record`);
      return id;
    }
  }
}

/** A person's name counts as filled in only when some part of it has text. */
export function isEmptyValue(value: unknown): boolean {
  if (value === null || value === undefined || value === "") return true;
  if (typeof value === "string") return value.trim() === "";
  if (Array.isArray(value)) return value.length === 0 || value.every(isEmptyValue);
  if (typeof value === "object" && "fullName" in value) {
    const name = value as Record<string, unknown>;
    return ["fullName", "firstName", "lastName"].every((k) => isEmptyValue(name[k]));
  }
  return false;
}
