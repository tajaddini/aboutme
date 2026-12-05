import type { ContactContent } from '@/lib/content/types';
import styles from './Contact.module.css';

/**
 * Heading, paragraph and links float over the calm ocean on a soft scrim (no boxes). The content block
 * is the particles' quiet zone (`contact-content`).
 */
export function Contact({ contact }: { contact: ContactContent }) {
  return (
    <div className={styles.root}>
      <div className={styles.scrim} aria-hidden="true" />
      <div className={styles.scroll} data-scroll-region>
        <div className={styles.stack} data-particle-anchor="contact-content">
          <div className={styles.intro}>
            <p className="eyebrow" data-reveal>
              {contact.title}
            </p>
            <h2 className={styles.heading} data-reveal>
              {contact.heading}
            </h2>
            <div className={styles.lede} data-reveal dangerouslySetInnerHTML={{ __html: contact.html }} />
          </div>
          <ul className={styles.links} data-reveal>
            {contact.links.map((l) => (
              <li key={l.href}>
                <a
                  className={styles.link}
                  href={l.href}
                  {...(l.href.startsWith('http') ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                >
                  <span className={styles.label}>{l.label}</span>
                  <span className={styles.value}>{l.value}</span>
                  <svg className={styles.arrow} viewBox="0 0 16 16" aria-hidden="true">
                    <path d="M4.5 11.5l7-7M5.5 4.5h6v6" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <p className={styles.footer} data-reveal>
        {contact.footer}
      </p>
    </div>
  );
}
