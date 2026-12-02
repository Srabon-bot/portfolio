/* Example hero composition for the Field Pass kit.
 *
 * Copy/adapt into the live site's hero. The important parts are:
 *   - the pass wrapper is `position: relative`, z-index 0, and sized
 *   - the copy column sits at z-index 1, above the pass
 *   - the hero clips X but not Y, so the card can be dragged out
 *
 * This example uses the portfolio-3.0 class names and
 * styles/hero-integration.css. In a Tailwind-only site, translate the
 * three commented rules into utilities (see README §4).
 */

import { Pass } from "@/components/pass/Pass";

export function HeroExample() {
  return (
    <section className="hero" id="top">
      <div className="shell hero-grid">
        <div className="hero-copy">
          <p className="hero-name">Md. Shahriar Hossain Srabon</p>

          <h1 className="hero-title">
            Full-stack engineer building
            <br />
            <em>useful things</em> for the web.
          </h1>

          <p className="hero-lead">
            MERN and Next.js. Based in Dhaka, Bangladesh.
          </p>

          <div className="hero-actions">
            <a className="btn btn-primary" href="#work">
              See the work
            </a>
            <a className="btn" href="mailto:srabon361@gmail.com">
              Email me
            </a>
          </div>
        </div>

        {/* Sized pass column. z-0 keeps it behind body copy; the hero
            must not clip vertically. */}
        <div className="hero-pass">
          <Pass />
        </div>
      </div>
    </section>
  );
}
