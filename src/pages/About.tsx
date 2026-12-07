import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';

export default function About() {
  return <section className="about-band section-pad about-page">
    <div className="about-mark"><img src="/logo.png" alt="Marafiki Muziki"/></div>
    <div className="about-copy"><span className="section-tag">WHO WE ARE</span><h1>A band that brings you home.</h1><p>Marafiki Muziki is built around connection. Our live experiences blend musicianship, atmosphere and community into nights that feel personal rather than ordinary. We believe the best music does more than entertain — it creates belonging.</p><p>Explore our events to find the next gathering and reserve a place.</p><Link className="button primary" to="/events">Explore events <ArrowRight size={18}/></Link></div>
  </section>;
}
