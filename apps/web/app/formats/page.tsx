import type { Metadata } from 'next';
import Link from 'next/link';
import {
  CATEGORIES,
  FORMATS,
  formatsInCategory,
  getFormat,
  pairSlug,
  targetsFor,
  type FormatId,
} from '@recast/formats';
import styles from '../site.module.css';

export const metadata: Metadata = {
  title: 'Supported Formats',
  description: 'Every file format Recast reads and writes, and what each one converts to.',
};

export default function FormatsPage() {
  return (
    <>
      <div className={styles.plainBand}>
        <h1 className={styles.title}>Supported Formats</h1>
        <p className={styles.lede}>
          {FORMATS.length} formats in {CATEGORIES.length} groups. Pick a target to open that
          converter.
        </p>
      </div>

      <div className={styles.sections}>
        {CATEGORIES.map((category) => (
          <section key={category.id} aria-labelledby={`cat-${category.id}`}>
            <h2 id={`cat-${category.id}`} className={styles.sectionTitle}>
              {category.label}
            </h2>
            <ul className={styles.formatList}>
              {formatsInCategory(category.id).map((format) => {
                const id = format.id as FormatId;
                const targets = targetsFor(id).filter((t) => t !== id);
                return (
                  <li key={id} id={id} className={styles.formatRow}>
                    <span className={styles.bigTag}>{format.label}</span>
                    <div>
                      <h3 className={styles.formatName}>{format.name}</h3>
                      <p className={styles.cardText}>{format.about}</p>
                      {targets.length > 0 ? (
                        <ul className={styles.chips} aria-label={`Convert ${format.label} to`}>
                          {targets.map((t) => (
                            <li key={t}>
                              <Link href={`/${pairSlug(id, t)}`} className={styles.chip}>
                                {getFormat(t).label}
                              </Link>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className={styles.count}>Output only.</p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
