import type { SqlAnswer, SqlValue } from "@infinitary/contracts";

export const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export const LANES = [
  ["working", "Working"],
  ["checks", "Checks"],
  ["review", "Review"],
  ["waiting-on-you", "Waiting on you"],
] as const;

export const TOKENS = [
  ["input", "Input"],
  ["output", "Output"],
  ["cache_read", "Cache read"],
  ["cache_write", "Cache write"],
] as const;

// The published timeline includes child operations. Count top-level tasks so
// a review subtask's own timeline is not added to its parent's Review lane.
export const TIME_SQL = `
  SELECT tt.lane, SUM(tt.minutes) AS minutes, COUNT(DISTINCT tt.task_id) AS task_count
  FROM v_task_time_v1 AS tt
  JOIN v_tasks_v1 AS t ON t.task_id = tt.task_id
  WHERE tt.closed_at >= (strftime('%s', 'now') - 604800) * 1000 AND t.parent_id IS NULL
    AND t.kind IN ('work', 'decision', 'question')
    AND tt.lane IN ('working', 'checks', 'review', 'waiting-on-you')
  GROUP BY tt.lane`;

export const USAGE_SQL = `
  SELECT CASE WHEN key = 'FIRSTMATE' THEN 'first_mate' ELSE 'crew' END AS source,
    SUM(input) AS input, SUM(output) AS output,
    SUM(cache_read) AS cache_read, SUM(cache_write) AS cache_write
  FROM v_usage_v1
  WHERE at >= (strftime('%s', 'now') - 604800) * 1000
  GROUP BY source`;

export const PRICE_SQL = `
  WITH prices AS (
    SELECT CASE
      WHEN u.key = 'FIRSTMATE' THEN 'first_mate'
      WHEN NULLIF(t.project_key, '') IS NULL THEN 'unassigned'
      ELSE 'project'
    END AS source,
    CASE WHEN u.key = 'FIRSTMATE' THEN NULL ELSE NULLIF(t.project_key, '') END AS project_key,
    SUM(u.cost) AS dollars
    FROM v_usage_v1 AS u
    LEFT JOIN v_tasks_v1 AS t ON t.task_id = u.task_id
    WHERE u.at >= (strftime('%s', 'now') - 604800) * 1000
    GROUP BY 1, 2
  )
  SELECT prices.source, prices.project_key, p.name AS project_name,
    prices.dollars
  FROM prices
  LEFT JOIN v_projects_v1 AS p ON p.key = prices.project_key
  ORDER BY prices.dollars IS NULL, prices.dollars DESC, prices.project_key`;

export function rowsOf(answer: SqlAnswer | null) {
  return answer && !("refused" in answer) && !answer.truncated ? answer.rows : null;
}

export type PriceRow = NonNullable<ReturnType<typeof rowsOf>>[number];

// PRICE_SQL orders the known estimates from highest to lowest.
export function topProjects(rows: PriceRow[]) {
  return rows.flatMap((row) => {
    if (row.source !== "project" || typeof row.project_key !== "string" || reading(row.dollars) === null) return [];
    return [{ row, id: row.project_key, name: String(row.project_name ?? row.project_key) }];
  }).slice(0, 5);
}

export function reading(value: SqlValue | undefined) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

export function formatMinutes(value: number) {
  if (value > 0 && value < 1) return "<1m";
  const minutes = Math.round(value);
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  if (!hours) return `${remainder}m`;
  return remainder ? `${hours}h ${remainder}m` : `${hours}h`;
}

// A week's total reads in whole hours once it passes ten; the minutes stay in the row's exact reading.
export function formatLaneTime(value: number) {
  return value >= 600 ? `${Math.round(value / 60).toLocaleString("en")}h` : formatMinutes(value);
}

const wholeCompact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 0 });
const decimalCompact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

export function formatTokens(value: number) {
  const unit = value >= 1e12 ? 1e12 : value >= 1e9 ? 1e9 : value >= 1e6 ? 1e6 : 1e3;
  const format = value >= unit && value < 10 * unit ? decimalCompact : wholeCompact;
  return format.format(value);
}

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
export function formatDollars(value: number) {
  return value > 0 && value < 0.01 ? "<$0.01" : usd.format(value);
}

export function barWidth(value: number, max: number) {
  return max > 0 ? `${value / max * 100}%` : "0%";
}
