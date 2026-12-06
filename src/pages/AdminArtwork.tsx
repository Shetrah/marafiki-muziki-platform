import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { subscribeAllEvents } from '../lib/data';
import type { EventWithId } from '../lib/types';

type ArtworkResult = { pngPath: string; pdfPath: string; pngUrl: string; pdfUrl: string };

export default function AdminArtwork() {
  const [events, setEvents] = useState<EventWithId[]>([]);
  const [eventId, setEventId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<ArtworkResult[]>([]);

  useEffect(() => subscribeAllEvents((items) => {
    setEvents(items);
    setEventId((current) => current || items[0]?.id || '');
  }, setError), []);

  async function createTicketDesign() {
    setBusy(true); setError(''); setResults([]);
    try {
      const { data, error: invokeError } = await supabase.functions.invoke('generate-ticket-artwork', {
        body: { eventId, model: 'standard', variations: 1 },
      });
      if (invokeError) throw invokeError;
      setResults((data as { results: ArtworkResult[] }).results);
    } catch (reason: any) {
      setError(reason?.message || 'Could not create the ticket design.');
    } finally {
      setBusy(false);
    }
  }

  const selectedEvent = events.find((item) => item.id === eventId);

  return <>
    <div className="admin-page-head"><div><span className="section-tag">TICKETS</span><h1>Ticket design</h1><p>Choose an event with an uploaded poster to create its ticket design.</p></div></div>
    {error && <div className="error-box">{error}</div>}
    <section className="admin-panel" style={{ maxWidth: 720 }}>
      <label className="admin-form-label">Event<select value={eventId} onChange={(e) => { setEventId(e.target.value); setResults([]); }}><option value="">Choose event</option>{events.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
      {selectedEvent?.posterUrl && <img src={selectedEvent.posterUrl} alt={`${selectedEvent.title} poster`} style={{ display: 'block', width: 240, maxHeight: 280, objectFit: 'contain', margin: '16px 0' }} />}
      <button className="button primary" type="button" disabled={!selectedEvent?.posterUrl || busy} onClick={createTicketDesign}>{busy ? 'Preparing ticket…' : 'Create ticket design'}</button>
      {results.map((item) => <p key={item.pngPath} role="status" style={{ marginTop: 18 }}>Ticket design ready · <a href={item.pngUrl} target="_blank" rel="noreferrer">Preview</a> · <a href={item.pdfUrl} target="_blank" rel="noreferrer">Download PDF</a></p>)}
    </section>
  </>;
}
