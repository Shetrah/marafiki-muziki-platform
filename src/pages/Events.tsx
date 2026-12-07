import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CalendarDays, MapPin, Music2, Ticket, Users } from 'lucide-react';
import { subscribePublicEventHistory } from '../lib/data';
import { formatDate, formatKes, formatTimeRange, isEventPast } from '../lib/format';
import type { EventWithId } from '../lib/types';
import SEO from '../components/SEO';

function percent(numerator: number, denominator: number) {
  return denominator > 0 ? Math.round((numerator / denominator) * 100) : null;
}

function EventCard({ event, past }: { event: EventWithId; past: boolean }) {
  const available = Math.max(event.capacity - event.reserved, 0);
  const attendanceRate = percent(event.checkedIn, event.reserved);
  const bookingRate = percent(event.reserved, event.capacity);
  return <article className={`event-list-card${past ? ' past-event-card' : ''}`}>
    <Link to={`/events/${event.id}`} className="event-list-poster">{event.posterUrl && <img src={event.posterUrl} alt={event.title}/>}
      <span className={past ? 'event-status-badge' : available === 0 ? 'sold-out-badge' : 'spaces-badge'}>{past ? 'PAST EVENT' : available === 0 ? 'SOLD OUT' : `${available} SPACES LEFT`}</span>
    </Link>
    <div className="event-list-info"><small>{formatDate(event.eventDate)}</small><h2>{event.title}</h2>{event.description && <p>{event.description}</p>}
      <div className="event-info-lines"><span><CalendarDays/> {formatTimeRange(event.startTime, event.endTime)}</span>{event.venue && <span><MapPin/> {event.venue}</span>}{event.musicBy && <span><Music2/> {event.musicBy}</span>}<span><Ticket/> {event.priceKes > 0 ? `${formatKes(event.priceKes)} per person` : 'Free entry'}</span></div>
      {past ? <><div className="past-event-metrics" aria-label="Event attendance summary">
        <div className="event-metric"><Users/><strong>{event.checkedIn}</strong><span>Guests checked in</span></div>
        <div className="event-metric"><strong>{attendanceRate === null ? '—' : `${attendanceRate}%`}</strong><span>Of reserved guests attended</span></div>
        <div className="event-metric"><strong>{bookingRate === null ? '—' : `${bookingRate}%`}</strong><span>Capacity reserved</span></div>
      </div><p className="attendance-caption">Attendance uses recorded ticket check-ins; reservation and capacity figures are shown for context.</p>
      <Link className="button secondary" to={`/events/${event.id}`}>View event details <ArrowRight size={18}/></Link></>
      : <><p className="event-availability">{event.reserved} of {event.capacity} spaces reserved · {available} available</p><Link className="button primary" to={`/events/${event.id}`}>{available === 0 ? 'View Event' : 'Book Your Space'} <ArrowRight size={18}/></Link></>}
    </div>
  </article>;
}

export default function Events() {
  const [events, setEvents] = useState<EventWithId[]>([]);
  const [error, setError] = useState('');
  useEffect(() => subscribePublicEventHistory(setEvents, setError), []);
  const { upcoming, past } = useMemo(() => {
    const upcoming: EventWithId[] = [], past: EventWithId[] = [];
    for (const event of events) (isEventPast(event.eventDate, event.status) ? past : upcoming).push(event);
    upcoming.sort((a, b) => a.eventDate.localeCompare(b.eventDate));
    past.sort((a, b) => b.eventDate.localeCompare(a.eventDate));
    return { upcoming, past };
  }, [events]);

  return <><SEO title="Live Music Events in Kenya | Marafiki Muziki" description="Browse upcoming Marafiki Muziki events, see dates, venues and ticket prices, and explore attendance records from past events." path="/events"/><section className="events-page section-pad">
    <div className="page-hero"><span className="section-tag">MARAFIKI EVENTS</span><h1>Find your next <em>vibe.</em></h1><p>Explore upcoming events or look back at past nights, with attendance records from ticket check-ins.</p></div>
    {error && <div className="error-box">{error}</div>}
    <section className="events-group"><div className="events-group-heading"><span className="section-tag">WHAT'S NEXT</span><h2>Upcoming events</h2><p>Event details, availability and booking information.</p></div>
      <div className="events-list-grid">{upcoming.map(event => <EventCard key={event.id} event={event} past={false}/>)}
        {upcoming.length === 0 && !error && <div className="empty-public-card"><Music2/><h3>No upcoming events yet.</h3><p>Check back soon for the next Marafiki Muziki experience.</p></div>}
      </div>
    </section>
    <section className="events-group past-events-group"><div className="events-group-heading"><span className="section-tag">THE GOOD NIGHTS</span><h2>Past events</h2><p>See how each event went using its recorded attendance and booking figures.</p></div>
      <div className="events-list-grid">{past.map(event => <EventCard key={event.id} event={event} past/>)}
        {past.length === 0 && !error && <div className="empty-public-card"><CalendarDays/><h3>Past event records will appear here.</h3><p>Completed event details and attendance summaries will be available here.</p></div>}
      </div>
    </section>
  </section></>;
}
