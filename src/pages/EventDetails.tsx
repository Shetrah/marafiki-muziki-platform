import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { CalendarDays, Clock3, MapPin, Music2, ShieldCheck, Ticket, Users } from 'lucide-react';
import { createBooking, getEvent } from '../lib/data';
import { formatDate, formatKes, formatTimeRange, isEventPast } from '../lib/format';
import { supabaseAuth } from '../lib/supabase';
import type { EventWithId } from '../lib/types';
import SEO from '../components/SEO';

export default function EventDetails() {
  const { eventId = '' } = useParams();
  const navigate = useNavigate();
  const [event, setEvent] = useState<EventWithId | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [paymentWaiting, setPaymentWaiting] = useState(false);
  const [paymentMessage, setPaymentMessage] = useState('');
  const [paymentConfirmed, setPaymentConfirmed] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ fullName:'', phone:'', email:'', quantity:1 });

  useEffect(() => {
    getEvent(eventId).then(setEvent).catch((e)=>setError(e.message)).finally(()=>setLoading(false));
  }, [eventId]);

  const available = useMemo(() => event ? Math.max(event.capacity-event.reserved,0) : 0, [event]);
  const maxQty = event ? Math.max(1, Math.min(event.maxTicketsPerBooking, available || 1)) : 1;
  const soldOut = !!event && available <= 0;
  const pastEvent = !!event && isEventPast(event.eventDate, event.status);
  const canBook = !!event && !!event.posterUrl && !pastEvent && event.status === 'published' && event.bookingOpen && !soldOut;
  const attendanceRate = event && event.reserved > 0 ? Math.round((event.checkedIn / event.reserved) * 100) : null;
  const bookingRate = event && event.capacity > 0 ? Math.round((event.reserved / event.capacity) * 100) : null;
  const totalAmountKes = event ? event.priceKes * form.quantity : 0;
  const eventSchema = event ? {
    '@context': 'https://schema.org',
    '@type': 'MusicEvent',
    name: event.title,
    description: event.description || `Live music event by Marafiki Muziki at ${event.venue || 'a venue in Kenya'}.`,
    startDate: `${event.eventDate}T${event.startTime}`,
    ...(event.endTime ? { endDate: `${event.eventDate}T${event.endTime}` } : {}),
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    performer: { '@type': 'MusicGroup', name: event.musicBy || 'Marafiki Muziki' },
    organizer: { '@type': 'Organization', name: 'Marafiki Muziki', url: 'https://www.marafikimuziki.co.ke/' },
    ...(event.venue ? { location: { '@type': 'Place', name: event.venue, ...(event.venueNote ? { address: event.venueNote } : {}) } } : {}),
    ...(event.posterUrl ? { image: [event.posterUrl] } : {}),
    offers: { '@type': 'Offer', price: event.priceKes, priceCurrency: 'KES', availability: available > 0 ? 'https://schema.org/InStock' : 'https://schema.org/SoldOut', url: `https://www.marafikimuziki.co.ke/events/${event.id}` },
  } : undefined;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!event) return;
    setError(''); setPaymentMessage(''); setPaymentConfirmed(false); setSubmitting(true);
    try {
      const result = await createBooking(event.id, form);
      if (!result.paymentRequired) {
        navigate(`/ticket/${event.id}/${result.ticketId}`);
        return;
      }

      setPaymentWaiting(true);
      setPaymentMessage(`Payment request: ${formatKes(result.amountKes)} for “${result.eventName}”. Check your phone for an M-Pesa prompt and enter your PIN if it appears.`);
      for (let attempt = 0; attempt < 30; attempt += 1) {
        await new Promise((resolve) => window.setTimeout(resolve, 4000));
        const { data, error: statusError } = await supabaseAuth.functions.invoke('payhero-check-payment', {
          body: { paymentId: result.paymentId },
        });
        if (statusError || !data?.ok) continue;
        if (data.status === 'paid' && data.ticketId) {
          setPaymentConfirmed(true);
          setPaymentMessage(`${formatKes(result.amountKes)} paid for “${result.eventName}”. Your ticket is ready.`);
          await new Promise((resolve) => window.setTimeout(resolve, 2200));
          navigate(`/ticket/${event.id}/${data.ticketId}`);
          return;
        }
        if (data.status === 'failed') throw new Error(`Payment for “${result.eventName}” was not completed. You can try booking again.`);
      }
      setPaymentMessage(`Payment for “${result.eventName}” is still waiting for confirmation. Keep this page open or select “Check payment status” to continue.`);
    } catch (err:any) {
      setPaymentMessage('');
      setError(err?.message || 'Unable to complete this booking.');
    } finally { setSubmitting(false); setPaymentWaiting(false); }
  }

  if (loading) return <div className="center-screen">Loading event…</div>;
  if (!event) return <div className="center-screen">Event not found.</div>;

  return <>
    <SEO title={event.title + ' | Marafiki Muziki Events'} description={`${event.title} — ${formatDate(event.eventDate)}${event.venue ? ` at ${event.venue}` : ''}. ${event.priceKes > 0 ? `Tickets ${formatKes(event.priceKes)} per person.` : 'Free entry.'} View details and book online.`} path={`/events/${event.id}`} image={event.posterUrl || undefined} noIndex={pastEvent} structuredData={eventSchema}/>
    <section className="event-detail-hero">
      <div className="event-detail-bg" style={{backgroundImage:event.posterUrl ? `linear-gradient(90deg,rgba(5,5,5,.98),rgba(5,5,5,.72),rgba(5,5,5,.2)),url(${event.posterUrl})` : 'linear-gradient(90deg,#050505,#15100d)'}}/>
      <div className="event-detail-copy"><span className="hero-kicker">MARAFIKI MUZIKI PRESENTS</span><h1>{event.title}</h1>{event.description && <p>{event.description}</p>}<div className="detail-meta"><span><CalendarDays/> {formatDate(event.eventDate)}</span><span><Clock3/> {formatTimeRange(event.startTime,event.endTime)}</span>{event.venue && <span><MapPin/> {event.venue}</span>}{event.musicBy && <span><Music2/> {event.musicBy}</span>}</div></div>
    </section>

    {pastEvent ? <section className="past-detail-section section-pad">
      <div className="past-detail-card"><span className="section-tag">EVENT RECAP</span><h2>How the event went</h2><p>Attendance is based on recorded ticket check-ins.</p>
        <div className="past-event-metrics detail-past-metrics"><div className="event-metric"><Users/><strong>{event.checkedIn}</strong><span>Guests checked in</span></div><div className="event-metric"><strong>{attendanceRate === null ? '—' : `${attendanceRate}%`}</strong><span>Of reserved guests attended</span></div><div className="event-metric"><strong>{bookingRate === null ? '—' : `${bookingRate}%`}</strong><span>Capacity reserved</span></div></div>
        <div className="past-detail-capacity"><span>{event.reserved} spaces reserved</span><span>{event.capacity} total capacity</span></div>
      </div>
    </section> : <section className="booking-zone section-pad">
      <div className="booking-event-panel">{event.posterUrl && <img src={event.posterUrl} alt={event.title}/>}<div className="slot-panel"><div><span>Capacity</span><strong>{event.capacity}</strong></div><div><span>Reserved</span><strong>{event.reserved}</strong></div><div><span>Available</span><strong>{available}</strong></div></div><div className="mini-meter"><i style={{width:`${Math.min(100,(event.reserved/Math.max(event.capacity,1))*100)}%`}}/></div>{event.venueNote && <p>{event.venueNote}</p>}</div>
      <form className="booking-form big-booking-form" onSubmit={submit}>
        <span className="section-tag">{event.priceKes > 0 ? 'M-PESA CHECKOUT' : 'FREE RESERVATION'}</span><h2>{event.priceKes > 0 ? 'Pay & book your space' : 'Book your space'}</h2><p>{event.priceKes > 0 ? `Pay ${formatKes(totalAmountKes)} for “${event.title}” (${formatKes(event.priceKes)} per person).` : 'Your themed QR e-ticket is created immediately after booking.'}</p>
        <label>Full name<input required value={form.fullName} onChange={e=>setForm({...form,fullName:e.target.value})} placeholder="Your full name"/></label>
        <label>Phone number<input required value={form.phone} onChange={e=>setForm({...form,phone:e.target.value})} placeholder="07xx xxx xxx"/></label>
        <label>Email address<input required type="email" value={form.email} onChange={e=>setForm({...form,email:e.target.value})} placeholder="you@example.com"/></label>
        <label>Number of spaces<select value={form.quantity} disabled={!canBook} onChange={e=>setForm({...form,quantity:Number(e.target.value)})}>{Array.from({length:maxQty},(_,i)=>i+1).map(n=><option key={n}>{n}</option>)}</select></label>
        {event.priceKes > 0 && <div className="booking-total"><span>Total for {form.quantity} {form.quantity === 1 ? 'person' : 'people'}</span><strong>{formatKes(totalAmountKes)}</strong></div>}
        {soldOut && <div className="error-box">This event is fully booked. Please contact Marafiki Muziki if more spaces are released.</div>}
        {!event.posterUrl && <div className="error-box">Online booking is unavailable because this event has no uploaded poster.</div>}
        {event.posterUrl && !event.bookingOpen && !soldOut && <div className="error-box">Online bookings are currently closed for this event.</div>}
        {error && <div className="error-box">{error}</div>}
        {paymentMessage && <div className={paymentConfirmed ? 'success-box' : 'payment-pending-box'} role="status">{paymentWaiting ? 'Checking payment… ' : ''}{paymentMessage}</div>}
        <button className="button primary full" disabled={!canBook || submitting}><Ticket size={19}/>{paymentWaiting ? 'Waiting for M-Pesa confirmation…' : submitting ? 'Starting checkout…' : event.priceKes > 0 ? paymentMessage ? 'Check payment status' : `Pay ${formatKes(totalAmountKes)} & Book` : 'Confirm Free Booking'}</button>
        <div className="safe-note"><ShieldCheck size={18}/><span>{event.priceKes > 0 ? 'The M-Pesa prompt and confirmation show the amount for this event. Your ticket is created only after PayHero confirms payment.' : 'Your booking details are kept private. The public QR ticket only shows the information needed for entry verification.'}</span></div>
      </form>
    </section>}
  </>;
}
