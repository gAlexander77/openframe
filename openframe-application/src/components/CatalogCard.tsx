// A library card for something made here, not a file: click +, double-click,
// or drag it onto the timeline.

import { Plus } from "../icons";
import { beginDrag, type DragPayload } from "../state/drag";

/** `name` is what its button is called where `label` alone says too little. */
export function CatalogCard(props: { label: string; name?: string; payload: DragPayload; onAdd: () => void; preview: React.ReactNode; className?: string; onContextMenu?: (e: React.MouseEvent) => void }) {
  const add = `Add ${props.name ?? props.label}`;
  return (
    <div className={`card ${props.className ?? ""}`} onContextMenu={props.onContextMenu} onPointerDown={(e) => beginDrag(e, props.payload)} onDoubleClick={props.onAdd}>
      <div className="card-thumb">
        {props.preview}
        <button className="card-add" aria-label={add} data-tip={add} onPointerDown={(e) => e.stopPropagation()} onClick={props.onAdd}>
          <Plus size={14} strokeWidth={2.4} />
        </button>
      </div>
      <span className="card-label" data-cut>{props.label}</span>
    </div>
  );
}