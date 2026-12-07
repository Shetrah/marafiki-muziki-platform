import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CalendarDays, LoaderCircle, Plus, Trash2 } from 'lucide-react';
import { deleteEvent, subscribeAllEvents } from '../lib/data';
import { formatDate } from '../lib/format';
import type { EventWithId } from '../lib/types';

export default function AdminEvents() {
  const [events, setEvents] = useState<EventWithId[]>([]);
  const [error, setError] = useState('');
  const [deletingId, setDeletingId] = useState('');

  useEffect(() => subscribeAllEvents(setEvents, setError), []);

  async function removeEvent(event: EventWithId) {
    const confirmed = window.confirm(
      `Permanently delete “${event.title}”? This also deletes its bookings, tickets, attendance records, and stored event files. This cannot be undone.`,
    );
    if (!confirmed) return;

    setDeletingId(event.id);
    setError('');
    try {
      await deleteEvent(event.id);
    } catch (reason: any) {
      setError(reason?.message || 'Unable to delete this event.');
    } finally {
      setDeletingId('');
    }
  }

  return <>
    <div className="admin-page-head">
      <div><span className="section-tag">EVENT MANAGEMENT</span><h1>Events</h1><p>Create, publish, edit and monitor every event.</p></div>
      <Link className="button primary" to="/admin/events/new"><Plus size={18}/> Create Event</Link>
    </div>
    {error && <div className="error-box" role="alert">{error}</div>}
    <div className="manage-event-grid">
      {events.map((event) => <article className="manage-event-card" key={event.id}>
        {event.posterUrl && <img src={event.posterUrl} alt={event.title}/>}
        <div>
          <span className={`event-status ${event.status}`}>{event.status}</span>
          <h3>{event.title}</h3>
          <p><CalendarDays size={16}/>{formatDate(event.eventDate)}</p>
          <div className="manage-numbers"><span><b>{event.reserved}</b> booked</span><span><b>{event.checkedIn || 0}</b> attended</span><span><b>{Math.max(event.capacity - event.reserved, 0)}</b> left</span></div>
          <div className="manage-event-actions">
            <Link className="manage-link" to={`/admin/events/${event.id}`}>Manage event <ArrowRight size={17}/></Link>
            <button className="delete-event-button" type="button" disabled={!!deletingId} onClick={() => void removeEvent(event)}>
              {deletingId === event.id ? <LoaderCircle size={17} className="spin"/> : <Trash2 size={17}/>} {deletingId === event.id ? 'Deleting…' : 'Delete event'}
            </button>
          </div>
        </div>
      </article>)}
      {events.length === 0 && <div className="admin-empty">No events yet.</div>}
    </div>
  </>;
}
