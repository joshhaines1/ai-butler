import { ArrowUpDown, Plus, Search, SlidersHorizontal } from 'lucide-react';
import { useCallback, useDeferredValue, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useGarments, useWearStats } from '@/app/data';
import { PhotoRow } from '@/components/PhotoRow';
import { Photo } from '@/components/Photo';
import { SampleButton } from '@/components/SampleButton';
import { Button, Empty, IconButton, Loading, MultiField, PageHeader, Sheet, buttonClass, cx, type Option } from '@/components/ui';
import { plural } from '@/lib/format';
import { categoryOptions, colorOptions, occasionOptions, preferenceOptions, seasonOptions, statusOptions } from '@/lib/options';
import { BulkBar } from './BulkBar';
import { FACETS, SORTS, filterCloset, readFilters, type Facet } from './filter';
import { GarmentTile } from './GarmentTile';
import crochetCardigan from '@/images/crochet-cardigan.webp';
import denimJacket from '@/images/denim-jacket.webp';
import redBlazer from '@/images/red-blazer.webp';

const EMPTY_PHOTOS = [crochetCardigan, redBlazer, denimJacket];

const SHEET_FACETS: [Facet, string, readonly Option<string>[]][] = [
  ['category', 'Category', categoryOptions],
  ['color', 'Color', colorOptions],
  ['season', 'Season', seasonOptions],
  ['occasion', 'Occasion', occasionOptions],
  ['preference', 'Preference', preferenceOptions],
  ['status', 'Status', statusOptions],
];

export function ClosetPage() {
  const { data: garments } = useGarments();
  const stats = useWearStats();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState(() => params.get('q') ?? '');
  const [filtering, setFiltering] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [selection, setSelection] = useState<Set<string>>(new Set());

  const deferredQuery = useDeferredValue(query);
  const filters = useMemo(() => readFilters(params), [params]);
  const visible = useMemo(
    () => filterCloset(garments ?? [], { ...filters, q: deferredQuery }, stats),
    [garments, filters, deferredQuery, stats],
  );

  // Each category in the rail wears its newest piece.
  const shelves = useMemo(() => categoryOptions.map((option) => {
    const pieces = (garments ?? []).filter((g) => g.category === option.value);
    const face = pieces.reduce<(typeof pieces)[number] | null>((newest, g) => (!newest || g.createdAt > newest.createdAt ? g : newest), null);
    return { ...option, count: pieces.length, face };
  }), [garments]);

  const toggle = useCallback((id: string) => {
    setSelection((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }, []);

  function setParam(key: string, values: string[]) {
    const next = new URLSearchParams(params);
    next.delete(key);
    for (const value of values) if (value) next.append(key, value);
    setParams(next, { replace: true, preventScrollReset: true });
  }
  function clearAll() {
    setQuery('');
    setParams({}, { replace: true });
  }
  function stopSelecting() {
    setSelecting(false);
    setSelection(new Set());
  }

  if (!garments) return <Loading />;

  if (!garments.length) {
    return (
      <>
        <PageHeader title="Closet" />
        <Empty
          art={<PhotoRow photos={EMPTY_PHOTOS} className="h-full" />}
          title="Your closet is empty"
          actions={
            <>
              <Link to="/add" className={buttonClass('primary')}><Plus size={18} />Add clothes</Link>
              <SampleButton />
            </>
          }
        >
          Photograph your clothes, or look around with a sample closet first. You can remove it anytime.
        </Empty>
      </>
    );
  }

  const filterCount = FACETS.reduce((sum, facet) => sum + filters[facet].length, 0);
  // Bulk changes only touch what's on screen, never something hidden by a filter.
  const selectedItems = visible.filter((g) => selection.has(g.id));

  return (
    <>
      <PageHeader
        title="Closet"
        actions={selecting ? (
          <>
            <Button variant="ghost" className="px-3" onClick={() => setSelection(new Set(visible.map((g) => g.id)))}>Select all</Button>
            <Button onClick={stopSelecting}>Done</Button>
          </>
        ) : (
          <Button onClick={() => setSelecting(true)}>Select</Button>
        )}
      />

      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search aria-hidden size={18} className="absolute top-1/2 left-3.5 -translate-y-1/2 text-muted" />
          <input
            type="search"
            aria-label="Search your closet"
            placeholder="Search your closet"
            className="field rounded-full pl-11"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setParam('q', [event.target.value]);
            }}
          />
        </div>
        <IconButton label={filterCount ? `Filters (${filterCount})` : 'Filters'} className="size-12 rounded-full border border-line bg-surface" onClick={() => setFiltering(true)}>
          <SlidersHorizontal size={18} />
          {filterCount > 0 && (
            <span aria-hidden className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-ink px-1 text-[11px] font-semibold text-bg tabular-nums">
              {filterCount}
            </span>
          )}
        </IconButton>
        {/* A round button, with the phone's or browser's own list of choices laid invisibly over it. */}
        <div className="relative flex size-12 shrink-0 items-center justify-center rounded-full border border-line bg-surface hover:bg-soft has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink">
          <ArrowUpDown aria-hidden size={18} />
          {filters.sort !== 'newest' && <span aria-hidden className="absolute -top-0.5 -right-0.5 size-3 rounded-full bg-ink" />}
          <select
            aria-label="Sort by"
            title={`Sort by: ${SORTS[filters.sort]}`}
            className="absolute inset-0 cursor-pointer appearance-none rounded-full opacity-0"
            value={filters.sort}
            onChange={(e) => setParam('sort', [e.target.value === 'newest' ? '' : e.target.value])}
          >
            {Object.entries(SORTS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
      </div>

      <div role="group" aria-label="Category" className="no-scrollbar -mx-4 mt-2 flex gap-2 overflow-x-auto px-4 py-2 md:mx-0 md:flex-wrap md:px-0">
        <button type="button" className="chip px-5" aria-pressed={!filters.category.length} onClick={() => setParam('category', [])}>All</button>
        {shelves.map(({ value, label, count, face }) => {
          const only = filters.category.length === 1 && filters.category[0] === value;
          return (
            <button
              key={value}
              type="button"
              className={cx('chip', face && 'pl-1.5')}
              aria-pressed={filters.category.includes(value)}
              onClick={() => setParam('category', only ? [] : [value])}
            >
              {face && <Photo id={face.imageId} className="size-8 shrink-0 rounded-full" />}
              {label}
              <span className="text-xs text-muted tabular-nums">{count}</span>
            </button>
          );
        })}
      </div>

      <p aria-live="polite" className="my-2 text-sm text-muted">
        {visible.length === garments.length ? plural(garments.length, 'piece') : `${visible.length} of ${plural(garments.length, 'piece')}`}
      </p>

      {visible.length ? (
        <ul aria-label="Clothes" className={cx('-mx-1 grid grid-cols-2 gap-x-1 gap-y-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6', selecting && 'select-none')}>
          {visible.map((g) => (
            <GarmentTile key={g.id} garment={g} selecting={selecting} selected={selection.has(g.id)} onToggle={toggle} />
          ))}
        </ul>
      ) : (
        <Empty title="Nothing matches" actions={<Button onClick={clearAll}>Clear search and filters</Button>} />
      )}

      {selecting && <BulkBar items={selectedItems} onDone={stopSelecting} />}

      <Sheet
        open={filtering}
        onOpenChange={setFiltering}
        title="Filter your closet"
        footer={
          <>
            <Button variant="ghost" onClick={clearAll}>Clear all</Button>
            <Button variant="primary" onClick={() => setFiltering(false)}>Show {plural(visible.length, 'piece')}</Button>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          {SHEET_FACETS.map(([facet, label, options]) => (
            <MultiField key={facet} label={label} empty="Any" options={options} value={filters[facet]} onChange={(values) => setParam(facet, values)} />
          ))}
        </div>
      </Sheet>
    </>
  );
}
