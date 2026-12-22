import type { Program } from "../../shared/types.ts";
import styles from "./ProgramPicker.module.css";

interface Props {
  programs: Program[];
  value: string;
  onChange: (program: string) => void;
}

/** Real radio buttons, so arrow keys and screen readers work without extra code. */
export function ProgramPicker({ programs, value, onChange }: Props) {
  if (!programs.length) return null;
  return (
    <fieldset className={styles.set}>
      <legend>Program</legend>
      <div className={styles.row}>
        {[{ id: "", name: "Show all" }, ...programs].map((p) => (
          <label key={p.id || "all"}>
            <input type="radio" name="program" value={p.id} checked={value === p.id} onChange={() => onChange(p.id)} />
            <span>{p.name}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
