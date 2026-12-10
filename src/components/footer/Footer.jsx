import React, {useContext} from "react";
import "./Footer.scss";
import {Fade} from "../../components/reveal/Reveal";
import emoji from "react-easy-emoji";
import StyleContext from "../../contexts/StyleContext";

export default function Footer() {
  const {isDark} = useContext(StyleContext);
  return (
    <Fade bottom duration={1000} distance="5px">
      <div className="footer-div">
        <p className={isDark ? "dark-mode footer-text" : "footer-text"}>
          {emoji(
            "Built by Byung Min Choi (Paul) · Backend Engineer · Cloud Architect · AI Agent Builder"
          )}
        </p>
        <p className={isDark ? "dark-mode footer-text" : "footer-text"}>
          Portfolio hub powered by{" "}
          <a
            href="https://github.com/saadpasta/developerFolio"
            target="_blank"
            rel="noreferrer"
          >
            developerFolio
          </a>
        </p>
      </div>
    </Fade>
  );
}
