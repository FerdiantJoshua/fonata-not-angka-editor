import MainEditorPage from "pages/MainEditorPage/MainEditorPage";
import { Route, BrowserRouter as Router, Routes } from "react-router-dom";

const AppRouter = () => {
  return (
    <Router>
      <Routes>
        <Route path="/" element={<MainEditorPage/>}></Route>
      </Routes>
    </Router>
  );
}

export default AppRouter;
