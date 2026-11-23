import Link from "next/link";
import MarketingHeader from "@/components/marketing-header";
import styles from "./page.module.css";

export default function HomePage() {
  return (
    <div className={styles.container}>
      <MarketingHeader />
      <main className={styles.hero}>
        <span className={styles.placeholder}>[Placeholder: owner to supply]</span>
        <h1 className={styles.title}>Sabi</h1>
        <p className={styles.description}>
          AI study companion for Nigerian undergraduate students. Course questions and guided
          research with checked sources.
        </p>
        <div className={styles.ctaGroup}>
          <Link href="/signup" className="button-primary">
            Get started
          </Link>
          <Link href="/about" className="button-secondary">
            Learn more
          </Link>
        </div>
      </main>
    </div>
  );
}
