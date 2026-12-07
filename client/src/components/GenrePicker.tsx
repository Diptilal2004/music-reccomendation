import { useState, type JSX } from "react";

export function GenrePicker({
  genres,
  selected,
  onChange,
}: {
  genres: readonly string[];
  selected: readonly string[];
  onChange: (next: string[]) => void;
}): JSX.Element {
  const [filter, setFilter] = useState<string>("");
  const selectedSet: Set<string> = new Set(selected);
  const visibleGenres: string[] = genres.filter((genre: string) =>
    genre.toLowerCase().includes(filter.trim().toLowerCase()),
  );

  const toggleGenre = (genre: string): void => {
    if (selectedSet.has(genre)) {
      onChange(selected.filter((item: string) => item !== genre));
    } else {
      onChange([...selected, genre]);
    }
  };

  return (
    <div>
      <input
        type="search"
        value={filter}
        onChange={(event: React.ChangeEvent<HTMLInputElement>) => {
          setFilter(event.target.value);
        }}
        placeholder="Filter genres…"
        aria-label="Filter genres"
        className="w-full rounded-xl border border-neutral-700 bg-neutral-900 px-4 py-2.5 text-sm text-white placeholder-neutral-500 focus:border-emerald-500 focus:outline-none"
      />
      <div className="mt-4 flex flex-wrap gap-2">
        {visibleGenres.map((genre: string) => {
          const isSelected: boolean = selectedSet.has(genre);
          return (
            <button
              key={genre}
              type="button"
              aria-pressed={isSelected}
              onClick={() => toggleGenre(genre)}
              className={`rounded-full border px-4 py-2 text-sm font-medium transition-colors ${
                isSelected
                  ? "border-emerald-400 bg-emerald-500 text-neutral-950"
                  : "border-neutral-700 bg-neutral-900 text-neutral-200 hover:border-emerald-600 hover:text-emerald-300"
              }`}
            >
              {genre}
            </button>
          );
        })}
        {visibleGenres.length === 0 && (
          <p className="text-sm text-neutral-500">No genres match your filter.</p>
        )}
      </div>
    </div>
  );
}
