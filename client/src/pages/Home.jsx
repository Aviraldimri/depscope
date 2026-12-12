import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const FEATURES = [
  {
    title: 'Health score',
    text: 'Every dependency gets a 0–100 score based on how far behind it is, whether it is deprecated and how long since its last release. Your project gets a grade from A to F.',
  },
  {
    title: 'Fix-first list',
    text: 'See the few upgrades that matter most, with the exact npm install command and how risky each one is.',
  },
  {
    title: 'Score history',
    text: 'Every scan is saved, so you can see on a chart whether your project is getting healthier or falling behind.',
  },
];

const STEPS = [
  { title: 'Create a project', text: 'One project per app or repository you want to track.' },
  { title: 'Paste your package.json', text: 'Or upload the file. DepScope checks every dependency on npm.' },
  { title: 'Fix and re-scan', text: 'Work through the fix-first list and watch your score go up.' },
];

export default function Home() {
  const { isLoggedIn } = useAuth();
  // Logged-in users go straight to their projects; new visitors sign up first.
  const startLink = isLoggedIn ? '/dashboard' : '/register';

  return (
    <div className="container">
      <section className="hero">
        <h1>Your dependencies are quietly falling behind</h1>
        <p className="muted">
          Packages slip several major versions behind, get deprecated or stop being maintained, and nobody notices
          until an upgrade becomes a painful migration. DepScope shows how healthy your npm dependencies are, what to
          fix first, and whether things are getting better.
        </p>
        <Link to={startLink} className="btn btn-primary btn-large">
          Get started
        </Link>
      </section>

      <section className="section">
        <div className="card-grid">
          {FEATURES.map((feature) => (
            <div className="card" key={feature.title}>
              <h3>{feature.title}</h3>
              <p className="muted">{feature.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="section">
        <h2 className="center">How it works</h2>
        <ol className="steps">
          {STEPS.map((step, index) => (
            <li className="card" key={step.title}>
              <span className="step-number">{index + 1}</span>
              <h3>{step.title}</h3>
              <p className="muted">{step.text}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
