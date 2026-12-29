/**
 * Questions and disputes (0.27.0, DEC-38; data of 0.24.0, DEC-34): ask about a credit, a missing booking or eligibility, and
 * read the answers. Someone other than the person who decided answers.
 * Must never: show another Member's question or a customer's details.
 */
import { DISPUTE_SUBJECT_WORDS } from '@c369/contracts';
import { Block, LoadError, MyShell } from '../../../components/my/MyShell';
import { DisputeForm } from '../../../components/ProgrammeForms';
import { openWorkspace } from '../../../lib/guard';
import { day, ist } from '../../../lib/format';
import { memberSales, myDisputes } from '../../../lib/session';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Questions and disputes · LinkUp369' };

export default async function MemberQuestions() {
  const { account, preview } = await openWorkspace('member');
  const [disputes, sales] = preview ? [[], null] : await Promise.all([myDisputes(), memberSales()]);
  const mine = (disputes ?? []).filter((d) => d.programme === 'member');
  return (
    <MyShell account={account} area="questions" preview={preview} title="Questions and disputes" lead="A person other than the one who decided answers you here.">
      {disputes === null && <LoadError what="Your questions" />}
      {mine.length > 0 && (
        <Block title="Your questions">
          <ul className="my-questions">
            {mine.map((d) => (
              <li key={d.id}>
                <p>
                  <strong>{DISPUTE_SUBJECT_WORDS[d.subject]}</strong> <span className={`my-tag ${d.status === 'open' ? 'wait' : 'ok'}`}>{d.status === 'open' ? 'Waiting for an answer' : 'Answered'}</span>
                </p>
                <p>{d.message}</p>
                <p className="my-soft">
                  {d.number} · {ist(d.createdAt)}
                </p>
                {d.answer && (
                  <blockquote>
                    <strong>Answer</strong>
                    <p>{d.answer}</p>
                  </blockquote>
                )}
              </li>
            ))}
          </ul>
        </Block>
      )}
      {!preview && (
        <Block title="Ask a question">
          <DisputeForm programme="member" sales={(sales?.sales ?? []).map((s) => ({ id: s.id, label: `${s.tourTitle}, ${day(s.startDate)}, ${s.customer}` }))} />
        </Block>
      )}
    </MyShell>
  );
}
