import { useState } from 'react';
import { emptyCv, type Cv } from './cv/schema';
import { loadCv } from './cv/storage';
import { Editor } from './editor/Editor';
import { TemplatePicker } from './TemplatePicker';

function loadSafely() {
  try {
    return loadCv();
  } catch {
    return null; // Storage is blocked. The editor shows the save warning.
  }
}

export function App() {
  const [cv, setCv] = useState<Cv | null>(loadSafely);
  return cv ? <Editor cv={cv} onChange={setCv} /> : <TemplatePicker onPick={(id) => setCv(emptyCv(id))} />;
}
