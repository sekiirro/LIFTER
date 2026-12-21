'use client';

/**
 * Genuine source port of 21st.dev Send Button by @m.umairwaheedansari
 * https://21st.dev/@m.umairwaheedansari/components/send-button (id 5976)
 *
 * Preserved original mechanics:
 *   - Paper-plane SVG glyph with `fly-1` hover bob (`translateY(0.1em) <-> -0.1em`)
 *   - Icon tilts & glides forward on hover while label shifts gracefully
 *
 * LIFTER adaptations:
 *   - Styled with CSS Module + Apple/S91 semantic tokens (zero styled-components)
 *   - RTL-aware plane orientation and hover trajectory
 *   - Reduced-motion safe
 */
import styles from './IntakeControls.module.css';

export function NextSendButton({
  label,
  disabled = false,
  type = 'submit',
  onClick,
}: {
  label: string;
  disabled?: boolean;
  type?: 'submit' | 'button';
  onClick?: () => void;
}) {
  return (
    <button
      type={type}
      disabled={disabled}
      className={styles.sendBtn}
      data-control="send-button"
      data-source="m.umairwaheedansari/send-button"
      onClick={onClick}
    >
      <span className={styles.sendLabel}>{label}</span>
      <span className={styles.sendSvgWrap1} aria-hidden="true">
        <span className={styles.sendSvgWrap}>
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            width={16}
            height={16}
            className={styles.sendSvg}
          >
            <path fill="none" d="M0 0h24v24H0z" />
            <path
              fill="currentColor"
              d="M1.946 9.315c-.522-.174-.527-.455.01-.634l19.087-6.362c.529-.176.832.12.684.638l-5.454 19.086c-.15.529-.455.547-.679.045L12 14l6-8-8 6-8.054-2.685z"
            />
          </svg>
        </span>
      </span>
    </button>
  );
}
