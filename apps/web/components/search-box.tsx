'use client';

import { useState } from 'react';

/**
 * Search for a list screen. Submitting sets the term, clearing drops it; the list
 * reloads with `?q=` and returns to its first page, because a cursor from the previous
 * term means nothing for the new one.
 *
 * Submitting rather than typing keeps one request per search instead of one per
 * keystroke, which matters on a list that counts rows on every call.
 */
export function SearchBox({
  placeholder,
  onSearch,
}: {
  placeholder: string;
  onSearch: (term: string) => void;
}) {
  const [term, setTerm] = useState('');

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSearch(term.trim());
      }}
      style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', margin: '8px 0' }}
    >
      <input
        type="search"
        aria-label={placeholder}
        placeholder={placeholder}
        value={term}
        maxLength={200}
        onChange={(event) => setTerm(event.target.value)}
      />
      <button type="submit">Search</button>
      <button
        type="button"
        onClick={() => {
          setTerm('');
          onSearch('');
        }}
      >
        Clear
      </button>
    </form>
  );
}
