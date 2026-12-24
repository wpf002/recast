import Link from 'next/link';
import { CATEGORIES, FORMATS, formatsInCategory, getFormat, pairSlug } from '@recast/formats';
import { Converter } from '@/components/Converter';
import { ArrowRight } from '@/components/Icons';
import { POPULAR_PAIRS } from '@/lib/popular';
import styles from './site.module.css';

export default function HomePage() {
  return (
    <>
      <Converter
        heading={
          <>
            <h1 className={styles.title}>Convert Any File To Any Format</h1>
            <p className={styles.lede}>
              Images, video, audio, documents, ebooks, archives, data, and fonts. {FORMATS.length}{' '}
              formats, no account.
            </p>
          </>
        }
      />

      <div className={styles.sections}>
        <section aria-labelledby="popular">
          <h2 id="popular" className={styles.sectionTitle}>
            Popular Conversions
          </h2>
          <ul className={styles.chips}>
            {POPULAR_PAIRS.map(([from, to]) => (
              <li key={`${from}-${to}`}>
                <Link href={`/${pairSlug(from, to)}`} className={styles.chip}>
                  {getFormat(from).label} <ArrowRight size={14} /> {getFormat(to).label}
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="handles">
          <h2 id="handles" className={styles.sectionTitle}>
            What It Converts
          </h2>
          <div className={styles.cards}>
            {CATEGORIES.map((category) => {
              const formats = formatsInCategory(category.id);
              return (
                <div key={category.id} className={styles.card}>
                  <div className={styles.cardHead}>
                    <h3 className={styles.cardTitle}>{category.label}</h3>
                    <span className={styles.count}>{formats.length}</span>
                  </div>
                  <ul className={styles.chips}>
                    {formats.map((format) => (
                      <li key={format.id}>
                        <Link
                          href={`/formats#${format.id}`}
                          className={styles.chip}
                          title={format.name}
                        >
                          {format.label}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </section>

        <div className={styles.split}>
          <section id="how" aria-labelledby="how-title">
            <h2 id="how-title" className={styles.sectionTitle}>
              How It Works
            </h2>
            <ol className={styles.steps}>
              <li>
                <div>
                  <h3>Add Files</h3>
                  <p>Drop them on the page or pick them from your device. Mix types if you want.</p>
                </div>
              </li>
              <li>
                <div>
                  <h3>Pick A Format</h3>
                  <p>
                    Each file only shows formats it can become. Open the options to set quality or
                    size.
                  </p>
                </div>
              </li>
              <li>
                <div>
                  <h3>Download</h3>
                  <p>Every file gets its own download the moment it finishes.</p>
                </div>
              </li>
            </ol>
          </section>

          <section id="files" aria-labelledby="files-title" className={styles.prose}>
            <h2 id="files-title" className={styles.sectionTitle}>
              Your Files
            </h2>
            <p>
              Your upload is deleted as soon as its conversion ends. The result is deleted on a
              timer, or right away when you remove it from the list.
            </p>
            <p>There are no accounts. A download link works only for someone who has it.</p>
          </section>
        </div>
      </div>
    </>
  );
}
