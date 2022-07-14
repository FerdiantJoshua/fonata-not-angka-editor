import React from "react";

import AppRouter from "routers/Routes"
import MainNavbar from "components/MainNavbar/MainNavbar";

function App() {
  return (
    <React.StrictMode>
      <MainNavbar/>
      <AppRouter />
    </React.StrictMode>
  );
}

export default App;
