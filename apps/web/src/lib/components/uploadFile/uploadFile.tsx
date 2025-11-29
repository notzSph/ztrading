import React from "react";
import { FaEllipsisV, FaPlus } from "react-icons/fa";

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
  const mainClass = `w-100 h-100 f-column flex-center-all o-hidden ${
    !src ? "c-pointer" : ""
  }`;
  return (
    <main
      className={mainClass}
      onClick={!src ? onClick : undefined}
      role="button"
      aria-label="Upload File"
      tabIndex={0}
    >
      <FaPlus size={200} />
      {src === "" ? (
        <>
          <h1>No File Selected</h1>
          <h2>Click to Upload</h2>
        </>
      ) : (
        <div
          className="c-pointer flex-center-all f-column"
          style={{ zIndex: 1000 }}
        >
          <h1>Selected {src}</h1>
          <button onClick={onUpdate}>Upload {src}</button>
        </div>
      )}
    </main>
  );
}
