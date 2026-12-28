import { PageMark } from './PageMark';
import './gram.css';

/** The page before its data, in its own shape: nothing moves when the foods arrive. */
export function LibraryLoading({ locale }: { locale: 'ar' | 'en' }) {
  const ar = locale === 'ar';
  return (
    <main
      className="gm gm-page"
      dir={ar ? 'rtl' : 'ltr'}
      lang={locale}
      aria-busy
    >
      <header className="gm-head">
        <PageMark />
        <div>
          <h1>{ar ? 'مكتبة الأكل' : 'Food library'}</h1>
          <p className="gm-facts">&nbsp;</p>
        </div>
      </header>
      <p className="gm-sr" role="status">
        {ar ? 'بنفتح المكتبة' : 'Opening the library'}
      </p>
      <div className="gm-desk">
        <div className="gm-side">
          <div className="gm-find" />
          <div className="gm-measure" />
          <div className="gm-scroll">
            <Rows />
          </div>
        </div>
      </div>
    </main>
  );
}
const Rows = () => (
  <ul className="gm-waiting" aria-hidden>
    {[62, 48, 70, 54, 40, 66, 52, 58].map((width, i) => (
      <li key={i}>
        <i />
        <span style={{ width: `${width}%` }} />
      </li>
    ))}
  </ul>
);
