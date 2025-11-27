import React from "react";
import { FaPlus } from "react-icons/fa";
import styles from "./uploadFile.module.scss";

interface UploadFileProps {
  src: string;
  onClick?: React.MouseEventHandler<HTMLDivElement>;
  onUpdate?: () => void;
}

export default function UploadFileComponent({
  src = "",
  onClick,
  onUpdate,
}: UploadFileProps) {
  const mainClass = `${styles.surface} w-100 h-100 f-column flex-center-all o-hidden ${!src ? "c-pointer" : ""}`;
  return (
    <main
      className={mainClass}
      onClick={!src ? onClick : undefined}
      role="button"
      aria-label="Upload File"
      tabIndex={0}
    >
      <span className={styles.iconWrap}>
        <FaPlus size={72} />
      </span>
      {src === "" ? (
        <>
          <h1 className={styles.title}>No File Selected</h1>
          <p className={styles.copy}>Click to upload a CSV and continue the current workflow.</p>
        </>
      ) : (
        <div className={`${styles.selection} c-pointer flex-center-all f-column`}>
          <h1 className={styles.title}>Selected {src}</h1>
          <button onClick={onUpdate}>Upload {src}</button>
        </div>
      )}
    </main>
  );
}
