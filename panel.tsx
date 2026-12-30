import type { PanelProps, SqlAnswer } from "@infinitary/contracts";
import { Empty, MicroLabel } from "@infinitary/ui";
import { useEffect, useState } from "react";
import {
  LANES, PRICE_SQL, TIME_SQL, TOKENS, USAGE_SQL,
  barWidth, formatDollars, formatLaneTime, formatMinutes, formatTokens, reading, rowsOf, topProjects,
} from "./metrics";
import type { PriceRow } from "./metrics";
import styles from "./panel.css";

function useQuery(reads: PanelProps["reads"], sql: string) {
  const [answer, setAnswer] = useState<SqlAnswer | null>(null);
  useEffect(() => reads.subscribe("sql", { sql }, setAnswer), [reads, sql]);
  return rowsOf(answer);
}

// The lanes are compared with each other, not measured against a limit, so a bar has no track behind it.
function Bar({ value, max, lead = false }: { value: number; max: number; lead?: boolean }) {
  return (
    <span className="bar" aria-hidden="true">
      <span className={lead ? "fill lead" : "fill"} style={{ width: barWidth(value, max) }} />
    </span>
  );
}

// A fold's header: the region's label, and the library's fold mark at its end.
function FoldHeader({ children }: { children: string }) {
  return (
    <summary>
      <MicroLabel>{children}</MicroLabel>
      <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
        <path d="m9 6 6 6-6 6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </summary>
  );
}

function TokenCell({ value }: { value: number | null }) {
  return (
    <td className="amount" aria-label={value === null ? "Not recorded" : `${value.toLocaleString("en")} tokens`}
      title={value === null ? "Not recorded" : `${value.toLocaleString("en")} tokens`}>
      {value === null ? "–" : formatTokens(value)}
    </td>
  );
}

function PriceValue({ row }: { row?: PriceRow }) {
  const amount = reading(row?.dollars);
  if (amount === null) return <span className="amount" title="No estimate recorded">–</span>;
  return <span className="amount" title="USD at list price">{formatDollars(amount)}</span>;
}

function Prices({ rows }: { rows: PriceRow[] }) {
  const firstMate = rows.find((row) => row.source === "first_mate");
  const projects = topProjects(rows);
  return (
    <details open>
      <FoldHeader>Top projects</FoldHeader>
      {projects.length === 0 ? <Empty>No project estimates recorded</Empty> : (
        <ol className="project-prices" role="list" aria-label="Top five projects by recorded estimate in USD at list price">
          {projects.map(({ row, id, name }) => (
            <li className="price-row" key={id}>
              <span className="project-name" title={name}>{name}</span>
              <PriceValue row={row} />
            </li>
          ))}
        </ol>
      )}
      <div className="price-row first-mate-price">
        <span>First mate</span>
        <PriceValue row={firstMate} />
      </div>
    </details>
  );
}

export default function Panel({ reads, rail }: PanelProps) {
  const times = useQuery(reads, TIME_SQL);
  const usage = useQuery(reads, USAGE_SQL);
  const prices = useQuery(reads, PRICE_SQL);
  const hasTimes = Boolean(times?.length);
  const hasUsage = Boolean(usage?.length);
  const taskCount = Math.max(0, ...(times ?? []).map((row) => reading(row.task_count) ?? 0));
  const lanes = LANES.map(([id, label]) => ({ id, label, minutes: reading(times?.find((row) => row.lane === id)?.minutes) }));
  const maxMinutes = Math.max(0, ...lanes.map(({ minutes }) => minutes ?? 0));
  const leaders = lanes.filter(({ minutes }) => minutes === maxMinutes && maxMinutes > 0);
  const lead = leaders.length === 1 ? leaders[0] : null;

  const crew = usage?.find((row) => row.source === "crew");
  const firstMate = usage?.find((row) => row.source === "first_mate");
  const tokens = TOKENS.map(([id, label]) => ({ id, label, crew: reading(crew?.[id]), firstMate: reading(firstMate?.[id]) }));

  const { show, summarize } = rail ?? {};
  const leadText = lead?.minutes == null ? null : `${lead.label} ${formatLaneTime(lead.minutes)}`;
  useEffect(() => {
    show?.(hasTimes || hasUsage, "No task time or token counts to chart");
    summarize?.(leadText ? [{ text: leadText }] : null);
  }, [hasTimes, hasUsage, leadText, show, summarize]);

  if (!hasTimes && !hasUsage) return null;
  return (
    <div className="cycle-time-panel">
      <style>{styles}</style>
      <div className="cycle-section">
        <div className="scope">
          <MicroLabel>Last 7 days</MicroLabel>
          {hasTimes && (
            <span title="Top-level tasks closed in the last seven days">
              <span className="amount">{taskCount.toLocaleString("en")}</span> {taskCount === 1 ? "task" : "tasks"} closed
            </span>
          )}
        </div>
        {hasTimes ? (
          <div className="lanes" role="group" aria-label="Total time by lane for tasks closed in the last seven days. Lanes can overlap.">
            {lanes.map(({ id, label, minutes }) => (
              <div className={lead?.id === id ? "lane lead" : "lane"} key={id}
                title={minutes === null ? undefined : `${label}: ${formatMinutes(minutes)}`}>
                <span>{label}</span>
                {minutes !== null && <Bar value={minutes} max={maxMinutes} lead={lead?.id === id} />}
                <span className="amount lane-value">{minutes === null ? "–" : formatLaneTime(minutes)}</span>
              </div>
            ))}
          </div>
        ) : times && <Empty>No closed tasks with recorded time</Empty>}
      </div>
      {(hasUsage || usage) && (
        <details open>
          <FoldHeader>Recorded tokens</FoldHeader>
          {hasUsage ? (
            <table aria-label="Tokens recorded by crew and First mate in the last seven days">
              <thead>
                <tr><th scope="col" aria-label="Token category" /><th scope="col">Crew</th><th scope="col">First mate</th></tr>
              </thead>
              <tbody>
                {tokens.map((row) => (
                  <tr key={row.id}>
                    <th scope="row">{row.label}</th>
                    <TokenCell value={row.crew} />
                    <TokenCell value={row.firstMate} />
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <Empty>No token use recorded</Empty>}
        </details>
      )}
      {Boolean(prices?.length) && prices && <Prices rows={prices} />}
    </div>
  );
}
