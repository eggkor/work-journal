import { useRef, useState } from "react";

import type { Interval } from "../lib/intervals";
import {
  exportFilename,
  mergeIntervals,
  parseJournal,
  planImport,
  serializeExport,
  type ImportPlan,
} from "../lib/journal";

type Props = {
  intervals: Interval[];
  isWorking: boolean;
  onImport: (next: Interval[]) => void;
};

type Pending = { plan: ImportPlan; filename: string };

const JournalIO = ({ intervals, isWorking, onImport }: Props) => {
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleExport = () => {
    setError(null);
    const blob = new Blob([serializeExport(intervals)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = exportFilename();
    link.click();
    URL.revokeObjectURL(url);
    setNote(`Exported ${intervals.length} session${intervals.length === 1 ? "" : "s"}.`);
  };

  const handleFile = async (file: File) => {
    setError(null);
    setNote(null);
    const result = parseJournal(await file.text());
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setPending({ plan: planImport(intervals, result.intervals), filename: file.name });
  };

  const close = () => {
    setPending(null);
    // Let the same file be picked again after a cancel.
    if (fileRef.current) fileRef.current.value = "";
  };

  const applyMerge = () => {
    if (!pending) return;
    const { plan } = pending;
    onImport(mergeIntervals(intervals, plan.incoming));
    setNote(
      plan.added + plan.updated === 0
        ? "Nothing to merge — the journal already had all of it."
        : `Merged: ${plan.added} added, ${plan.updated} updated.`,
    );
    close();
  };

  const applyReplace = () => {
    if (!pending) return;
    onImport(pending.plan.incoming);
    setNote(`Replaced the journal with ${pending.plan.incoming.length} sessions.`);
    close();
  };

  return (
    <div className="journal-io">
      <div className="journal-io-actions">
        <button
          type="button"
          onClick={handleExport}
          disabled={intervals.length === 0}
          title={
            intervals.length === 0
              ? "Nothing recorded yet"
              : "Download the journal as a JSON file"
          }
        >
          Export
        </button>
        <button type="button" onClick={() => fileRef.current?.click()}>
          Import
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="visually-hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void handleFile(file);
          }}
        />
        {isWorking && (
          <span className="journal-io-hint">
            The running session isn’t exported until you Stop it.
          </span>
        )}
      </div>

      {note && !pending && <p className="journal-io-note">{note}</p>}
      {error && (
        <p className="journal-io-error" role="alert">
          {error}
        </p>
      )}

      {pending && (
        <div className="import-dialog" role="dialog" aria-label="Confirm import">
          <p className="import-filename">Import {pending.filename}?</p>
          <ul className="import-summary">
            <li>
              <strong>{pending.plan.added}</strong> new
            </li>
            <li>
              <strong>{pending.plan.unchanged}</strong> already present
            </li>
            {pending.plan.updated > 0 && (
              <li>
                <strong>{pending.plan.updated}</strong> newer in the file
              </li>
            )}
            {pending.plan.stale > 0 && (
              <li>
                <strong>{pending.plan.stale}</strong> newer here
              </li>
            )}
          </ul>
          <p className="import-explain">
            <strong>Merge</strong> keeps everything, taking the newer copy of any session that
            differs. <strong>Replace</strong> discards the {pending.plan.localTotal} session
            {pending.plan.localTotal === 1 ? "" : "s"} in this browser and keeps only the file’s{" "}
            {pending.plan.incoming.length}.
          </p>
          <div className="import-buttons">
            <button type="button" onClick={applyMerge}>
              Merge
            </button>
            <button type="button" className="is-destructive" onClick={applyReplace}>
              Replace
            </button>
            <button type="button" onClick={close}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default JournalIO;
