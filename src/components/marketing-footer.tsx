import Link from "next/link";
import styles from "./marketing-footer.module.css";

export default function MarketingFooter() {
  return (
    <footer className={styles.footer}>
      <div className={styles.inner}>
        <Link href="/" className={styles.brand}>
          Sabi
        </Link>
        <nav className={styles.links} aria-label="Footer legal navigation">
          <Link href="/privacy" className={styles.link}>
            Privacy Policy
          </Link>
          <Link href="/terms" className={styles.link}>
            Terms of Service
          </Link>
          <Link href="/refund" className={styles.link}>
            Refund Policy
          </Link>
        </nav>
      </div>
    </footer>
  );
}

