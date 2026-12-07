import { useEffect, useState } from 'react';
import SEO from '../components/SEO';
import { Link } from 'react-router-dom';
import { ArrowRight, CalendarDays, Music2, Sparkles, Ticket } from 'lucide-react';
import { subscribePublishedEvents } from '../lib/data';
import { formatDate, formatKes, formatTimeRange, isEventPast } from '../lib/format';
import type { EventWithId } from '../lib/types';

export default function Home() {
  const [events, setEvents] = useState<EventWithId[]>([]);
  useEffect(() => subscribePublishedEvents(setEvents), []);
  const upcomingEvents = events.filter((event) => !isEventPast(event.eventDate, event.status));
  const featured = upcomingEvents[0];

  return (
    <>
      <SEO title="Marafiki Muziki | Live Music & Events in Kenya" description="Discover upcoming Marafiki Muziki live music events in Kenya. Explore event details, check availability and reserve your space online." path="/" structuredData={{'@context':'https://schema.org','@type':'MusicGroup',name:'Marafiki Muziki',url:'https://www.marafikimuziki.co.ke/',description:'A Band That Brings You Home. Discover live music events and performances in Kenya.'}}/>
      <section className="brand-hero">
        <div className="hero-noise"/>
        <div className="hero-copy-wide">
          <span className="hero-kicker"><Sparkles size={17}/> LIVE • SOULFUL • HOME</span>
          <h1>Music that feels <em>like home.</em></h1>
          <p>Marafiki Muziki creates intimate live experiences where people connect, sing, laugh and leave with memories that stay long after the final note.</p>
          <div className="hero-buttons">
            <Link className="button primary" to="/events"><Ticket size={19}/> Explore Events</Link>
            <Link className="button glass" to="/about"><Music2 size={19}/> Meet the Band</Link>
          </div>
        </div>
        <div className="hero-art">
          <div className="vinyl vinyl-one"><div/></div>
          <div className="vinyl vinyl-two"><div/></div>
          <img className="hero-logo" src="/logo.png" alt="Marafiki Muziki"/>
          <div className="pulse-ring r1"/><div className="pulse-ring r2"/><div className="pulse-ring r3"/>
        </div>
      </section>

      {featured && (
        <section className="featured-event section-pad">
          <div className="section-heading"><span>UP NEXT</span><h2>Your next unforgettable night.</h2><p>Reserve your place online and receive a QR e-ticket instantly.</p></div>
          <div className="featured-card">
            {featured.posterUrl && <div className="featured-poster"><img src={featured.posterUrl} alt={featured.title}/></div>}
            <div className="featured-copy">
              <span className="event-chip">NEXT EVENT</span>
              <h3>{featured.title}</h3>
              <p>{featured.description}</p>
              <div className="event-meta-grid">
                <div><CalendarDays/><span>{formatDate(featured.eventDate)}</span></div>
                <div><Music2/><span>{formatTimeRange(featured.startTime, featured.endTime)}</span></div>
                <div><Ticket/><span>{featured.priceKes > 0 ? `${formatKes(featured.priceKes)} per person` : 'Free entry'}</span></div>
              </div>
              <div className="slot-meter"><span>{Math.max(featured.capacity-featured.reserved,0)} spaces remaining</span><div><i style={{width:`${Math.min(100,(featured.reserved/Math.max(featured.capacity,1))*100)}%`}}/></div></div>
              <Link className="button primary" to={`/events/${featured.id}`}>View Event <ArrowRight size={18}/></Link>
            </div>
          </div>
        </section>
      )}

      <section className="events-teaser section-pad">
        <div className="section-heading"><span>EVENTS</span><h2>Choose your vibe.</h2></div>
        <div className="event-card-grid">
          {upcomingEvents.slice(0,3).map(event => <Link to={`/events/${event.id}`} className="public-event-card" key={event.id}><div className="event-card-image">{event.posterUrl && <img src={event.posterUrl} alt={event.title}/>}<span>{Math.max(event.capacity-event.reserved,0)} left</span></div><div className="event-card-body"><small>{formatDate(event.eventDate)}</small><h3>{event.title}</h3><p>{event.venue}</p><p>{event.priceKes > 0 ? formatKes(event.priceKes) : 'Free entry'}</p><div>View & book <ArrowRight size={16}/></div></div></Link>)}
          {upcomingEvents.length === 0 && <div className="empty-public-card"><Music2/><h3>New experiences are coming.</h3><p>Upcoming Marafiki Muziki events will appear here as soon as they are published.</p></div>}
        </div>
        {upcomingEvents.length > 0 && <div className="center-action"><Link className="button glass" to="/events">View All Events</Link></div>}
      </section>

    </>
  );
}
