import { Plus, Search, Shirt, SlidersHorizontal } from 'lucide-react';
import { useCallback, useDeferredValue, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useGarments, useWearStats } from '@/app/data';
import { SampleButton } from '@/components/SampleButton';
import { Button, Empty, Loading, MultiChoice, PageHeader, Select, Sheet, buttonClass, cx, type Option } from '@/components/ui';
import { plural } from '@/lib/format';
import { categoryOptions, colorOptions, occasionOptions, preferenceOptions, seasonOptions, statusOptions } from '@/lib/options';
import { BulkBar } from './BulkBar';
import { FACETS, SORTS, filterCloset, readFilters, type Facet } from './filter';
import { GarmentTile } from './GarmentTile';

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
          icon={<Shirt />}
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
        sub={visible.length === garments.length ? plural(garments.length, 'piece') : `${visible.length} of ${plural(garments.length, 'piece')}`}
        actions={selecting ? (
          <>
            <Button variant="ghost" onClick={() => setSelection(new Set(visible.map((g) => g.id)))}>Select all</Button>
            <Button onClick={stopSelecting}>Done</Button>
          </>
        ) : (
          <>
            <Button onClick={() => setSelecting(true)}>Select</Button>
            <Link to="/add" className={buttonClass('primary', 'max-md:hidden')}><Plus size={18} />Add clothes</Link>
          </>
        )}
      />

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-auto sm:flex-1">
          <Search aria-hidden size={18} className="absolute top-1/2 left-3.5 -translate-y-1/2 text-muted" />
          <input
            type="search"
            aria-label="Search your closet"
            placeholder="Search your closet"
            className="field pl-11"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setParam('q', [event.target.value]);
            }}
          />
        </div>
        <Button onClick={() => setFiltering(true)}>
          <SlidersHorizontal size={17} />
          Filters{filterCount ? ` (${filterCount})` : ''}
        </Button>
        <Select aria-label="Sort by" className="min-w-0 flex-1 sm:w-56 sm:flex-none" value={filters.sort} onChange={(e) => setParam('sort', [e.target.value === 'newest' ? '' : e.target.value])}>
          {Object.entries(SORTS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </Select>
      </div>

      <div role="group" aria-label="Category" className="no-scrollbar -mx-4 my-3 flex gap-2 overflow-x-auto px-4 py-1.5">
        <button type="button" className="chip" aria-pressed={!filters.category.length} onClick={() => setParam('category', [])}>All</button>
        {categoryOptions.map(({ value, label }) => {
          const only = filters.category.length === 1 && filters.category[0] === value;
          return (
            <button key={value} type="button" className="chip" aria-pressed={filters.category.includes(value)} onClick={() => setParam('category', only ? [] : [value])}>
              {label}
            </button>
          );
        })}
      </div>

      {visible.length ? (
        <ul aria-label="Clothes" className={cx('-mx-1 grid grid-cols-2 gap-x-1 gap-y-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5', selecting && 'select-none')}>
          {visible.map((g) => (
            <GarmentTile key={g.id} garment={g} selecting={selecting} selected={selection.has(g.id)} onToggle={toggle} />
          ))}
        </ul>
      ) : (
        <Empty icon={<Search />} title="Nothing matches" actions={<Button onClick={clearAll}>Clear search and filters</Button>} />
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
        <div className="space-y-5">
          {SHEET_FACETS.map(([facet, label, options]) => (
            <MultiChoice key={facet} label={label} options={options} value={filters[facet]} onChange={(values) => setParam(facet, values)} />
          ))}
        </div>
      </Sheet>
    </>
  );
}
