import { Plus } from 'lucide-react';
import { Link } from 'react-router';
import { useTrips } from '@/app/data';
import { PhotoRow } from '@/components/PhotoRow';
import { Empty, Loading, buttonClass } from '@/components/ui';
import denimShorts from '@/images/denim-shorts.webp';
import greyLinenShirt from '@/images/grey-linen-shirt.webp';
import rustBomberJacket from '@/images/rust-bomber-jacket.webp';
import { plural, shortDate } from '@/lib/format';
import { atNoon } from './trips';

const EMPTY_PHOTOS = [rustBomberJacket, greyLinenShirt, denimShorts];

export function TripsList() {
  const { data: trips } = useTrips();
  if (!trips) return <Loading />;

  const plan = <Link to="/looks/trips/new" className={buttonClass('primary')}><Plus size={18} />Plan a trip</Link>;
  if (!trips.length) {
    return (
      <Empty art={<PhotoRow photos={EMPTY_PHOTOS} className="h-full" />} title="No trips yet" actions={plan}>
        Going away? I’ll pick an outfit for each day and make you a packing list.
      </Empty>
    );
  }
  return (
    <>
      <div className="mb-4">{plan}</div>
      <ul aria-label="Trips" className="grid gap-3 lg:grid-cols-2">
        {trips.map((trip) => (
          <li key={trip.id}>
            <Link to={`/looks/trips/${trip.id}`} className="card press block p-4">
              <h2 className="display text-lg leading-snug break-words">{trip.name}</h2>
              <p className="mt-1 text-sm text-muted">
                {shortDate(atNoon(trip.days[0]!.date))} to {shortDate(atNoon(trip.days.at(-1)!.date))} · {plural(trip.days.length, 'day')}
                {trip.destination && ` · ${trip.destination.name}`}
              </p>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
