import { ArrowRight, CalendarDays, Mail, Ticket } from 'lucide-react';
import { Link } from 'react-router-dom';
import SEO from '../components/SEO';

export default function Contact() {
  return <><SEO title="Contact & Event Bookings | Marafiki Muziki" description="Find event details and book a Marafiki Muziki live music experience in Kenya." path="/contact"/><section className="contact-page section-pad">
    <div className="page-hero"><span className="section-tag">CONTACT & BOOKINGS</span><h1>Let’s plan your <em>next night out.</em></h1><p>For event information and reservations, open an event page to see its details and booking availability.</p></div>
    <div className="experience-grid contact-options">
      <article><div className="icon-orb"><CalendarDays/></div><h3>Event information</h3><p>Check each event’s date, time, venue, and event notes on its details page.</p><Link className="text-link" to="/events">Browse events <ArrowRight size={17}/></Link></article>
      <article><div className="icon-orb"><Ticket/></div><h3>Reservations</h3><p>Choose an upcoming event and reserve spaces through its booking form.</p><Link className="text-link" to="/events">Book an event <ArrowRight size={17}/></Link></article>
      <article><div className="icon-orb"><Mail/></div><h3>Already booked?</h3><p>Your ticket is available from the confirmation page after booking. Use its event and ticket details when asking for help.</p><Link className="text-link" to="/events">Find your event <ArrowRight size={17}/></Link></article>
    </div>
  </section></>;
}
