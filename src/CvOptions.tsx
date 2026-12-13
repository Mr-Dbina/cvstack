import type { Cv } from './cv/schema';

interface Props {
  cvs: Cv[];
  /** Stays an option when its CV is gone, so a save does not change the link without the user's choice. */
  value: string;
  none: string;
}

export function CvOptions({ cvs, value, none }: Props) {
  return (
    <>
      <option value="">{none}</option>
      {value && !cvs.some(({ id }) => id === value) && <option value={value}>CV no longer available</option>}
      {cvs.map(({ id, title }) => (
        <option key={id} value={id}>
          {title}
        </option>
      ))}
    </>
  );
}
