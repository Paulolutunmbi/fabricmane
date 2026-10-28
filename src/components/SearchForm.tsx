/** Plain GET form (works without JavaScript). The results page runs the text search. */
export function SearchForm({ className = "", defaultValue = "" }: { className?: string; defaultValue?: string }) {
  return (
    <form action="/search" role="search" className={className}>
      <label htmlFor="site-search" className="sr-only">
        Search fabrics
      </label>
      <div className="flex items-center rounded-full border-[1.5px] border-line bg-white transition-colors focus-within:border-ink">
        <input
          id="site-search"
          name="q"
          type="search"
          defaultValue={defaultValue}
          maxLength={80}
          placeholder="Search fabrics, e.g. lace, velvet, men"
          autoComplete="off"
          className="min-w-0 flex-1 bg-transparent px-4 py-2 text-base outline-none placeholder:text-muted"
        />
        <button type="submit" className="m-1 rounded-full bg-ink px-4 py-1.5 text-sm font-medium text-white transition-colors hover:bg-brand">
          Search
        </button>
      </div>
    </form>
  );
}
