import Link from "next/link";
import { Bot, Building2, CheckSquare, KeyRound, ListFilter, ShieldCheck } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";

const FEATURES = [
  { icon: Building2, title: "People, companies, deals", text: "Add your own objects and fields. Every record links to the others." },
  { icon: ListFilter, title: "Tables, boards, lists", text: "Filter and sort any field, or move deals across stages." },
  { icon: CheckSquare, title: "Tasks and notes", text: "Give work to a teammate and keep the history on the record." },
  { icon: Bot, title: "AI assistant", text: "Ask about your data. It always waits for your yes before a change." },
  { icon: KeyRound, title: "Open API", text: "Keys can be full access or read only, and stop when a member leaves." },
  { icon: ShieldCheck, title: "Separate workspaces", text: "Each company sees its own data only. This is covered by tests." },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-background">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-6 py-5">
        <span className="font-semibold">Harbor CRM</span>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Button asChild variant="ghost" size="sm">
            <Link href="/login">Sign in</Link>
          </Button>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-6 pb-20">
        <section className="py-16 sm:py-24">
          <h1 className="max-w-2xl text-4xl font-semibold tracking-tight sm:text-5xl">
            Know every customer. Lose no deal.
          </h1>
          <p className="mt-5 max-w-xl text-lg text-muted-foreground">
            One place for your contacts, deals, tasks and notes, on your own server.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild>
              <Link href="/register">Create an account</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/login">Sign in</Link>
            </Button>
          </div>
        </section>
        <section className="grid gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ icon: Icon, title, text }) => (
            <div key={title} className="bg-background p-6">
              <Icon className="h-5 w-5 text-primary" aria-hidden />
              <h2 className="mt-4 font-medium">{title}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{text}</p>
            </div>
          ))}
        </section>
      </main>
    </div>
  );
}
