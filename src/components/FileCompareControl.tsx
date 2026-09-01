import { useState } from "react";
import type { Relation } from "@domain/types";
import { IconUpload } from "./icons";

export interface FileCompareControlProps {
  relation: Relation;
  onFile: (file: File, relation: Relation) => void;
  disabled?: boolean;
  busy?: boolean;
}

const ACCEPT = ".csv,.tsv,.txt,.xlsx,.xlsm,.xls";

const COPY: Record<Relation, { title: string; subtitle: string; busy: string }> = {
  followers: {
    title: "Compare a followers CSV or Excel",
    subtitle: "Upload an older follower list to see who unfollowed you.",
    busy: "Reading follower file…",
  },
  following: {
    title: "Compare a following CSV or Excel",
    subtitle: "Upload an older following list to see who you unfollowed.",
    busy: "Reading following file…",
  },
};

export function FileCompareControl({ relation, onFile, disabled, busy }: FileCompareControlProps) {
  const [active, setActive] = useState(false);
  const inactive = disabled || busy;
  const copy = COPY[relation];

  const handleFiles = (files: FileList | null) => {
    const file = files?.[0];
    if (!file || inactive) return;
    onFile(file, relation);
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
        {busy ? copy.busy : copy.title}
      </strong>
      <span>{copy.subtitle}</span>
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
