import type { Metadata } from 'next';
import FeedbackForm from './FeedbackForm';

export const metadata: Metadata = {
  title: 'Current Affairs Feedback',
  description: 'Tell the Final Attempt team what you think of the current affairs articles and magazines, and what should be better.',
};

export default function Page() {
  return <FeedbackForm />;
}
