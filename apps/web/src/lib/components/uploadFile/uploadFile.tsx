import React from "react";
import { FaPlus } from "react-icons/fa";

import styles from "./uploadFile.module.scss";

interface UploadFileProps {
  src: string;
  onClick?: React.MouseEventHandler<HTMLButtonElement>;
  onUpdate?: () => void;
  actionLabel?: string;
  disabled?: boolean;
}

export default function UploadFileComponent({
  src = "",
  onClick,
  onUpdate,
  actionLabel = "Upload",
  disabled = false,
}: UploadFileProps) {
  if (!src) {
    return (
      <button
        type="button"
        className={`${styles.surface} ${styles.emptySurface} w-100 f-column flex-center-all`}
        onClick={onClick}
        aria-label="Choose a CSV file"
        disabled={disabled}
      >
        <span className={styles.iconWrap} aria-hidden="true">
          <FaPlus size={48} />
        </span>
        <span className={styles.title}>No file selected</span>
        <span className={styles.copy}>Choose a CSV to continue the current workflow.</span>
      </button>
    );
  }

  return (
    <section className={`${styles.surface} w-100 f-column flex-center-all`} aria-label="Selected upload file">
      <span className={styles.iconWrap} aria-hidden="true">
        <FaPlus size={48} />
      </span>
      <div className={`${styles.selection} flex-center-all f-column`}>
        <h2 className={styles.title}>Ready to upload</h2>
        <p className={styles.fileName}>{src}</p>
        <button type="button" onClick={onUpdate} disabled={disabled}>
          {actionLabel} {src}
        </button>
      </div>
    </section>
  );
}
