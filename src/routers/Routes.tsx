import MainEditorPage from "pages/MainEditorPage/MainEditorPage";
import TemplatePage from "pages/TemplatePage/TemplatePage";
import { Route, BrowserRouter as Router, Routes } from "react-router-dom";

const AppRouter = () => {
  return (
    <Router>
      <Routes>
        <Route path="/" element={<MainEditorPage/>}></Route>
        <Route path="/template" element={<TemplatePage/>}></Route>
      </Routes>
    </Router>
  );
}

export default AppRouter;
