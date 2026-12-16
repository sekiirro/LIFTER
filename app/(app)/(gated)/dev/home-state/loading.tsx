import { HomeSkeleton } from '../../../../../components/home/HomeSkeleton';
import { s91HomeEn } from '../../../../../lib/i18n/messages/s91-home.en';

export default function DevHomeStateLoading() {
  return <HomeSkeleton label={s91HomeEn.loadingHome} />;
}
