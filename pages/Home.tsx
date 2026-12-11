import React from 'react';
import Hero from '../components/Hero';
import Workspace from '../components/Workspace';
import { useAppContext } from '../hooks/useAppContext';

const Home = () => {
  const { agents } = useAppContext();

  // Scroll to the query box and put the caret in it, so the button leaves the
  // visitor ready to type instead of just moving the page.
  const handleTryDemo = () => {
    document.getElementById('workspace')?.scrollIntoView({ behavior: 'smooth' });
    const input = document.querySelector<HTMLTextAreaElement>('#workspace textarea');
    if (input) {
      setTimeout(() => input.focus({ preventScroll: true }), 350);
    }
  };

  const hasResults = agents.length > 0;

  return (
    <>
      {!hasResults && <Hero onTryDemo={handleTryDemo} />}
      <Workspace />
    </>
  );
};

export default Home;
