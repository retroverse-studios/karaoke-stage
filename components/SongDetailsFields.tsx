/**
 * SongDetailsFields Component
 *
 * A style to choose and a year to type, for one song or several.
 */

import React, { useEffect, useState } from 'react';
import { parseYear, SongDetails, StyleId, STYLES } from '../utils/songDetails';

interface SongDetailsFieldsProps {
  details: SongDetails;
  /** Called with what changed: the style, or a whole year, or undefined for one cleared */
  onChange: (change: SongDetails) => void;
  /** What the fields say when they are empty */
  noStyle?: string;
  noYear?: string;
  isDark: boolean;
}

const SongDetailsFields: React.FC<SongDetailsFieldsProps> = ({
  details,
  onChange,
  noStyle = 'No style',
  noYear = 'Year',
  isDark
}) => {
  const saved = details.year?.toString() ?? '';
  const [yearText, setYearText] = useState(saved);
  useEffect(() => setYearText(saved), [saved]);

  const changeYear = (text: string) => {
    setYearText(text);
    const year = parseYear(text);
    // Part of a year is not one yet
    if ((year !== undefined || text === '') && year !== details.year) onChange({ year });
  };

  const field = `min-w-0 h-11 rounded-xl px-3 text-sm border outline-none focus:ring-2 ${
    isDark
      ? 'bg-slate-900 border-white/10 focus:ring-white/20 text-white placeholder-gray-500'
      : 'bg-white border-gray-300 focus:ring-gray-300 text-gray-900 placeholder-gray-500'
  }`;

  return (
    <div className="flex gap-2">
      <select
        aria-label="Style"
        value={details.style ?? ''}
        onChange={(e) => onChange({ style: (e.target.value || undefined) as StyleId | undefined })}
        className={`flex-1 ${field}`}
      >
        <option value="">{noStyle}</option>
        {Object.entries(STYLES).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>
      <input
        type="text"
        inputMode="numeric"
        maxLength={4}
        aria-label="Year"
        placeholder={noYear}
        value={yearText}
        onChange={(e) => changeYear(e.target.value)}
        onBlur={() => setYearText(saved)}
        className={`w-20 ${field}`}
      />
    </div>
  );
};

export default SongDetailsFields;
