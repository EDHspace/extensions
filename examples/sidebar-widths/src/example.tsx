import { useState } from "react";
import { Panel } from "@edhspace/ui";
import "./styles.css";

export function SidebarExample({ title, hint }: { title: string; hint: string }) {
    const [count, setCount] = useState(0);
    const [note, setNote] = useState("");
    return (
        <Panel title={title}>
            <div className="sidebar-width-example">
                <p>{hint}</p>
                <button type="button" onClick={() => setCount((value) => value + 1)}>
                    Counter: {count}
                </button>
                <label>
                    Note
                    <input value={note} onChange={(event) => setNote(event.target.value)} />
                </label>
                <p>Your counter and note stay while the layout changes.</p>
            </div>
        </Panel>
    );
}
