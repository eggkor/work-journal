import Tracker from "./components/Tracker";

import "./App.css";

function App() {
  return (
    <>
      <section id="center">
        <div className="hero"></div>
        <div>
          <h1>Work Journal</h1>
          <p>Track your work hours</p>
        </div>
        <Tracker />
      </section>
    </>
  );
}

export default App;
