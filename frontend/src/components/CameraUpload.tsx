import { useEffect, useRef, useState, type ChangeEvent } from "react";
import type { Batch } from "../model";

export default function CameraUpload({
  batch,
  demo,
  onAttach,
  ready = true,
}: {
  batch: Batch;
  demo: boolean;
  ready?: boolean;
  onAttach: (file: File) => Promise<void>;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [pending, setPending] = useState(false);
  const upload = useRef<HTMLInputElement>(null);
  const capture = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!file) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  function choose(event: ChangeEvent<HTMLInputElement>) {
    const next = event.target.files?.[0];
    event.target.value = "";
    if (!next) return;
    setStatus("");
    setError("");
    setFile(null);
    if (!/\.(jpe?g|png|webp)$/i.test(next.name)) {
      setError("Use a .jpg, .jpeg, .png or .webp filename.");
      return;
    }
    if (!["image/jpeg", "image/png", "image/webp"].includes(next.type)) {
      setError("Choose a JPEG, PNG or WebP image.");
      return;
    }
    if (!next.size || next.size > 10 * 1024 * 1024) {
      setError("Choose an image between 1 byte and 10 MB.");
      return;
    }
    setFile(next);
  }
  async function attach() {
    if (!file) return;
    setPending(true);
    setError("");
    setStatus("");
    try {
      await onAttach(file);
      setStatus(
        demo
          ? `Demo image attached to ${batch.id} in this tab only.`
          : "Image uploaded.",
      );
      setFile(null);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not attach image. Try again.",
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <h2>Food image</h2>
          <p>Capture or upload an image for {batch.id}.</p>
        </div>
        <span aria-hidden="true">▧</span>
      </div>
      {preview || batch.imageUrl ? (
        <img
          className="food-preview"
          src={preview || batch.imageUrl}
          alt={`Food image ${preview ? "preview" : "attached"} for ${batch.id}`}
          onError={() => {
            setError("This image could not be decoded. Choose another file.");
            setFile(null);
          }}
        />
      ) : (
        <div className="photo-placeholder">
          <span aria-hidden="true">＋</span>
          <p>Add visual context to this batch</p>
        </div>
      )}
      <input
        ref={capture}
        className="sr-only"
        tabIndex={-1}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture="environment"
        onChange={choose}
        aria-label="Capture food image"
      />
      <input
        ref={upload}
        className="sr-only"
        tabIndex={-1}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={choose}
        aria-label="Upload food image"
      />
      <div className="actions">
        <button
          className="secondary"
          disabled={pending}
          onClick={() => capture.current?.click()}
        >
          Take photo
        </button>
        <button
          className="secondary"
          disabled={pending}
          onClick={() => upload.current?.click()}
        >
          Choose image
        </button>
      </div>
      <p className="caption">
        JPEG, PNG or WebP · Up to 10 MB for this prototype. Camera capture
        depends on your phone and browser.
      </p>
      {file && (
        <div className="actions">
          <button
            className="primary"
            disabled={pending || !ready}
            onClick={attach}
          >
            {pending
              ? "Attaching…"
              : demo
                ? "Attach to demo batch"
                : "Upload to batch"}
          </button>
          <button
            className="text-button"
            disabled={pending}
            onClick={() => setFile(null)}
          >
            Remove preview
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <p role="status">{status}</p>
      {!!batch.imageUrls?.length && (
        <ul>
          {batch.imageUrls.map((url, index) => (
            <li key={url}>
              <a href={url} target="_blank" rel="noreferrer">
                Uploaded image {index + 1}
              </a>
            </li>
          ))}
        </ul>
      )}
      <p className="caption">
        Images cannot establish whether food is safe to consume.
      </p>
    </section>
  );
}
