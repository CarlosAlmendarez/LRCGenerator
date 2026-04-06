'use client';

import { useRef } from 'react';

interface Props {
  label: string;
  accept: string;
  icon: string;
  fileName?: string;
  onChange: (file: File) => void;
}

export default function FileInput({ label, accept, icon, fileName, onChange }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <button
      type="button"
      onClick={() => inputRef.current?.click()}
      className={`
        group relative flex flex-col items-center gap-2 rounded-xl border-2 border-dashed p-5
        transition-all duration-200 cursor-pointer w-full text-left
        ${fileName
          ? 'border-indigo-500 bg-indigo-950/40 text-white'
          : 'border-white/20 bg-white/5 text-white/60 hover:border-white/40 hover:bg-white/10 hover:text-white/80'
        }
      `}
    >
      <span className="text-2xl">{icon}</span>
      <span className="text-xs font-semibold tracking-wide uppercase">{label}</span>
      <span className="text-xs truncate max-w-full px-2">
        {fileName ?? 'Click to upload'}
      </span>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onChange(f);
        }}
      />
    </button>
  );
}
