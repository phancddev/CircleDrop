import { useState } from "react";
import { IconUpload } from "./icons";

export interface FileCompareControlProps {
  onFile: (file: File) => void;
  disabled?: boolean;
  busy?: boolean;
}

const ACCEPT = ".csv,.tsv,.txt,.xlsx,.xlsm,.xls";

export function FileCompareControl({ onFile, disabled, busy }: FileCompareControlProps) {
  const [active, setActive] = useState(false);
  const inactive = disabled || busy;

  const handleFiles = (files: FileList | null) => {
    const file = files?.[0];
    if (!file || inactive) return;
    onFile(file);
  };

  return (
    <label
      className={`cd-dropzone${active ? " cd-dropzone--active" : ""}`}
      onDragEnter={(event) => {
        event.preventDefault();
        if (!inactive) setActive(true);
      }}
      onDragOver={(event) => {
        event.preventDefault();
        if (!inactive) setActive(true);
      }}
      onDragLeave={() => setActive(false)}
      onDrop={(event) => {
        event.preventDefault();
        setActive(false);
        handleFiles(event.dataTransfer.files);
      }}
      style={inactive ? { opacity: 0.5, pointerEvents: "none" } : undefined}
    >
      <strong style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
        <IconUpload size={16} />
        {busy ? "Reading file…" : "Compare a saved CSV or Excel"}
      </strong>
      <span>Upload an older follower list to see who unfollowed.</span>
      <input
        type="file"
        accept={ACCEPT}
        hidden
        disabled={inactive}
        onChange={(event) => {
          handleFiles(event.target.files);
          event.target.value = "";
        }}
      />
    </label>
  );
}
