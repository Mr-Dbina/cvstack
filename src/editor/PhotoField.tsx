import { ImagePlus, Trash2 } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { cropSquare, dragCrop, PHOTO_TYPES, photoError, type Crop } from '../cv/photo';

/** Pixels per side, about 300 per inch at the size the PDF prints. */
const PHOTO_SIZE = 600;

interface CropDialogProps {
  image: ImageBitmap;
  onSave: (photo: string) => void;
  onClose: () => void;
}

function CropDialog({ image, onSave, onClose }: CropDialogProps) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const pointer = useRef({ x: 0, y: 0 });
  const [crop, setCrop] = useState<Crop>({ zoom: 1, x: 0.5, y: 0.5 });
  const { left, top, side } = cropSquare(image, crop);

  useEffect(() => {
    if (!dialog.current!.open) dialog.current!.showModal();
  }, []);

  useEffect(() => {
    const context = canvas.current!.getContext('2d')!;
    context.imageSmoothingQuality = 'high';
    // JPEG has no transparency, so clear areas of a PNG would turn black.
    context.fillStyle = '#FFFFFF';
    context.fillRect(0, 0, PHOTO_SIZE, PHOTO_SIZE);
    context.drawImage(image, left, top, side, side, 0, 0, PHOTO_SIZE, PHOTO_SIZE);
  }, [image, left, top, side]);

  const slider = (key: keyof Crop, label: string, min: number, max: number, disabled = false) => (
    <div className="field">
      <label htmlFor={`${id}-${key}`}>{label}</label>
      <input
        id={`${id}-${key}`}
        type="range"
        min={min}
        max={max}
        step={0.01}
        value={crop[key]}
        disabled={disabled}
        onChange={(event) => setCrop({ ...crop, [key]: Number(event.target.value) })}
      />
    </div>
  );

  // Closing before the unmount lets the browser return focus to the upload button.
  return (
    <dialog ref={dialog} className="dialog crop-dialog" aria-labelledby={`${id}-title`} onClose={onClose}>
      <h2 id={`${id}-title`}>Crop your photo</h2>
      <p className="hint">Drag the photo or use the sliders</p>
      <canvas
        ref={canvas}
        width={PHOTO_SIZE}
        height={PHOTO_SIZE}
        role="img"
        aria-label="Cropped photo"
        onPointerDown={(event) => {
          if (!event.isPrimary) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          pointer.current = { x: event.clientX, y: event.clientY };
        }}
        onPointerMove={(event) => {
          if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
          // Not movementX, because browsers disagree on its unit.
          const width = event.currentTarget.clientWidth;
          const dx = (event.clientX - pointer.current.x) / width;
          const dy = (event.clientY - pointer.current.y) / width;
          pointer.current = { x: event.clientX, y: event.clientY };
          setCrop((old) => dragCrop(image, old, dx, dy));
        }}
      />
      {slider('zoom', 'Zoom', 1, 4)}
      {slider('x', 'Left to right', 0, 1, side >= image.width)}
      {slider('y', 'Top to bottom', 0, 1, side >= image.height)}
      <div className="dialog-actions">
        <button type="button" className="button" onClick={() => dialog.current!.close()}>
          Cancel
        </button>
        <button
          type="button"
          className="button primary"
          onClick={() => {
            onSave(canvas.current!.toDataURL('image/jpeg', 0.9));
            dialog.current!.close();
          }}
        >
          Use photo
        </button>
      </div>
    </dialog>
  );
}

interface Props {
  photo: string | undefined;
  onChange: (photo: string | undefined) => void;
}

export function PhotoField({ photo, onChange }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const uploadButton = useRef<HTMLButtonElement>(null);
  const [image, setImage] = useState<ImageBitmap | null>(null);
  const [error, setError] = useState<string | null>(null);

  const open = async (file: File) => {
    const problem = photoError(file);
    setError(problem);
    if (problem) return;
    try {
      setImage(await createImageBitmap(file));
    } catch {
      setError('This photo could not be opened. Try another JPEG, PNG or WebP photo up to 10 MB.');
    }
  };

  const remove = () => {
    if (!window.confirm("Remove your photo? This can't be undone.")) return;
    setError(null);
    onChange(undefined);
    uploadButton.current?.focus();
  };

  return (
    <section className="form-section">
      <h2>Photo</h2>
      <div className="photo-field">
        {photo && <img src={photo} alt="Your current photo" width={88} height={88} />}
        <button ref={uploadButton} type="button" className="button" onClick={() => input.current!.click()}>
          <ImagePlus aria-hidden /> {photo ? 'Change photo' : 'Upload photo'}
        </button>
        {photo && (
          <button type="button" className="icon-button" aria-label="Remove photo" onClick={remove}>
            <Trash2 aria-hidden />
          </button>
        )}
      </div>
      <input
        ref={input}
        type="file"
        hidden
        accept={PHOTO_TYPES.join(',')}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = ''; // Lets the user pick the same file again.
          if (file) void open(file);
        }}
      />
      {error ? (
        <p className="hint error" role="alert">
          {error}
        </p>
      ) : (
        <p className="hint">JPEG, PNG or WebP, up to 10 MB</p>
      )}
      {image && <CropDialog image={image} onSave={onChange} onClose={() => setImage(null)} />}
    </section>
  );
}
