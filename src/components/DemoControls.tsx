import type { DemoMode } from "../api/client.ts";
import styles from "./DemoControls.module.css";

const modes: [DemoMode, string][] = [
  ["", "Working normally"],
  ["slow", "Slow connection"],
  ["error", "Server down"],
  ["taken", "Seat taken at the last second"],
];

/** For whoever is reviewing the sample. A real site would not have this. */
export function DemoControls({ value, onChange }: { value: DemoMode; onChange: (mode: DemoMode) => void }) {
  return (
    <footer className={styles.bar}>
      <label htmlFor="demo">Reviewing the code? See how the page handles:</label>
      <select id="demo" value={value} onChange={(e) => onChange(e.target.value as DemoMode)}>
        {modes.map(([id, label]) => (
          <option key={id} value={id}>{label}</option>
        ))}
      </select>
    </footer>
  );
}
