"use strict";

const byId = (id) => document.getElementById(id);
const intro = byId("intro");
const blockIntro = byId("block-intro");
const game = byId("game");
const finish = byId("finish");
const questionView = byId("question");
const timeoutView = byId("timeout");
const timer = byId("timer");
const progress = byId("progress");
const start = byId("start");
const previous = byId("previous");
const next = byId("next");

let questions = [];
let index = 0;
let deadline = 0;
let interval;
let reviewing = false;
let blockReview;
let slideshow;

function readConfig(blocks) {
  if (!Array.isArray(blocks) || blocks.length === 0) {
    throw new Error("В quiz-config.js должен быть хотя бы один блок. Проверьте, что файл лежит рядом с index.html и в нём нет синтаксических ошибок.");
  }

  const numbers = new Set();
  for (const block of blocks) {
    if (!Number.isSafeInteger(block?.number) || block.number < 1 ||
        numbers.has(block.number) || !hasText(block.title) ||
        !Array.isArray(block.questions) || block.questions.length === 0) {
      throw new Error("У каждого блока должны быть уникальный целый номер от 1, название и хотя бы один вопрос.");
    }
    numbers.add(block.number);

    block.questions.forEach((question, position) => {
      const location = `Блок ${block.number}, вопрос ${position + 1}.`;
      if (!hasText(question?.title) || !["choice", "text", "order", "photo"].includes(question.type) ||
          !Number.isSafeInteger(question.seconds) || question.seconds < 1) {
        throw new Error(`${location} Проверьте название, тип и время в целых секундах больше нуля.`);
      }
      if (usesOptions(question.type) && (!Array.isArray(question.options) ||
          question.options.length < 2 || !question.options.every(isValidOption))) {
        throw new Error(`${location} Добавьте хотя бы два непустых варианта ответа.`);
      }
      if (question.type === "photo" && !isImageFile(question.image)) {
        throw new Error(`${location} Укажите имя фотографии в поле image.`);
      }
      if (question.answerImage != null && question.answerImage !== "" &&
          !isImageFile(question.answerImage)) {
        throw new Error(`${location} В поле answerImage укажите имя файла из папки images.`);
      }
    });
  }
  return [...blocks].sort((a, b) => a.number - b.number)
    .flatMap((block) => block.questions.map((question, position) => ({ block, question, position })));
}

function hasText(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function usesOptions(type) {
  return type === "choice" || type === "order";
}

function isImageFile(name) {
  return typeof name === "string" && /^[^/\\:#?]+\.(png|jpe?g|webp|gif)$/i.test(name);
}

function isValidOption(option) {
  return hasText(option) || isImageFile(option?.image);
}

function appendImage(container, filename, alt, className) {
  const image = document.createElement("img");
  image.className = className;
  image.alt = alt;
  image.addEventListener("error", () => {
    if (image.parentNode === container) container.textContent = `Нет файла ${filename}`;
  });
  image.src = `images/${encodeURIComponent(filename)}`;
  container.append(image);
}

function createOption(option) {
  const item = document.createElement("li");
  if (typeof option === "string") {
    item.textContent = option;
    return item;
  }

  const alt = hasText(option.alt) ? option.alt : "Изображение для варианта ответа";
  appendImage(item, option.image, alt, "option-image");
  return item;
}

function showQuizSettings({ title, finishTitle, teams = [] } = {}) {
  if (hasText(title)) {
    byId("quiz-title").textContent = title.trim();
    document.title = title.trim();
  }
  if (hasText(finishTitle)) {
    byId("finished-title").textContent = finishTitle.trim();
  }
  if (!Array.isArray(teams) || !teams.every(hasText)) {
    throw new Error("В quiz-config.js поле teams должно быть списком названий команд в кавычках.");
  }
  for (const team of teams) {
    const item = document.createElement("li");
    item.textContent = team.trim();
    byId("teams").append(item);
  }
  byId("team-section").hidden = teams.length === 0;
}

function updateTimer() {
  const now = Date.now();
  const remaining = Math.max(0, Math.ceil((deadline - now) / 1000));
  const minutes = String(Math.floor(remaining / 60)).padStart(2, "0");
  const seconds = String(remaining % 60).padStart(2, "0");
  timer.textContent = `${minutes}:${seconds}`;
  timer.classList.toggle("urgent", remaining <= 5);
  if (remaining > 0) {
    if (slideshow && now >= slideshow.startsAt) showImageSlide(now);
    return;
  }

  clearInterval(interval);
  questionView.hidden = true;
  timeoutView.hidden = false;
  next.focus();
}

function showImageSlide(now) {
  const { options, startsAt, duration, current } = slideshow;
  const nextIndex = Math.floor((now - startsAt) / duration) % options.children.length;
  if (nextIndex === current) return;

  if (current >= 0) options.children[current].hidden = true;
  options.children[nextIndex].hidden = false;
  options.hidden = false;
  slideshow.current = nextIndex;
}

function fitChoiceQuestion() {
  if (game.hidden || questionView.hidden || !questionView.classList.contains("choice")) return;

  const setScale = (value) => questionView.style.setProperty("--question-scale", value);
  setScale(1);
  if (questionView.scrollHeight <= questionView.clientHeight) return;

  let lower = 0.45;
  let upper = 1;
  for (let step = 0; step < 7; step += 1) {
    const scale = (lower + upper) / 2;
    setScale(scale);
    if (questionView.scrollHeight <= questionView.clientHeight) {
      lower = scale;
    } else {
      upper = scale;
    }
  }
  setScale(lower);
}

function announceBlock() {
  clearInterval(interval);
  const { block } = questions[index];
  const title = byId("block-title");
  progress.textContent = "";
  byId("block-number").textContent = `Блок ${block.number}`;
  title.textContent = block.title;
  const count = block.questions.length;
  const questionForms = { one: "вопрос", few: "вопроса", many: "вопросов", other: "вопросов" };
  const form = new Intl.PluralRules("ru").select(count);
  byId("block-question-count").textContent = `${count} ${questionForms[form]}`;
  const reviewButton = byId("review-previous-block");
  reviewButton.hidden = index === 0;
  if (index > 0) {
    reviewButton.textContent = `Ответы блока ${questions[index - 1].block.number}`;
  }
  game.hidden = true;
  blockIntro.hidden = false;
  title.focus();
}

function showFinish() {
  clearInterval(interval);
  game.hidden = true;
  finish.hidden = false;
  progress.textContent = "";
  const reviewButton = byId("review-last-block");
  reviewButton.textContent = `Ответы блока ${questions[questions.length - 1].block.number}`;
  reviewButton.hidden = false;
  byId("finished-title").focus();
}

function openBlockReview(end) {
  const block = questions[end - 1].block;
  let first = end - 1;
  while (first > 0 && questions[first - 1].block === block) first -= 1;
  blockReview = { first, end };
  reviewing = true;
  index = first;
  blockIntro.hidden = true;
  finish.hidden = true;
  game.hidden = false;
  showQuestion();
}

function exitBlockReview() {
  if (!blockReview) return;
  index = blockReview.end;
  blockReview = undefined;
  reviewing = false;
  if (index < questions.length) {
    announceBlock();
  } else {
    showFinish();
  }
}

function showQuestion() {
  clearInterval(interval);
  const { block, question, position } = questions[index];
  const prompt = byId("prompt");
  const options = byId("options");
  const instruction = byId("instruction");
  const answer = byId("answer");
  const photo = byId("question-photo");
  const photos = byId("question-photos");
  const answerPhoto = byId("answer-photo");
  const answerPhotoImage = byId("answer-photo-image");
  const isPhoto = question.type === "photo";
  const showAnswerPhoto = reviewing && isImageFile(question.answerImage);
  const hasAnswerText = hasText(question.answer);
  const hasOptions = usesOptions(question.type);
  const showSlides = !reviewing && hasOptions &&
    question.options.some((option) => typeof option !== "string");
  slideshow = undefined;
  const first = blockReview?.first ?? 0;
  const end = blockReview?.end ?? questions.length;
  const last = index + 1 === end;
  progress.textContent = reviewing
    ? `Ответ ${index - first + 1} из ${end - first}`
    : `Вопрос ${position + 1} из ${block.questions.length}`;
  byId("block").textContent = `Блок ${block.number} · ${block.title}`;
  prompt.textContent = question.title;
  const instructions = {
    choice: "Выберите вариант ответа.",
    text: "Запишите свой ответ.",
    order: "Запишите буквы вариантов в нужном порядке.",
  };
  instruction.textContent = instructions[question.type] ?? "";
  instruction.hidden = reviewing || showSlides || isPhoto;
  timer.hidden = reviewing;
  answer.hidden = !reviewing || (showAnswerPhoto && !hasAnswerText);
  answer.textContent = "";
  if (!answer.hidden) {
    answer.textContent = hasAnswerText
      ? `Правильный ответ: ${question.answer}`
      : "Ответ не указан.";
  }
  options.replaceChildren();
  if (hasOptions) {
    question.options.forEach((option, index) => {
      const item = createOption(option);
      item.value = index + 1;
      item.hidden = showSlides;
      options.append(item);
    });
  }
  options.hidden = !hasOptions || showSlides;
  photo.replaceChildren();
  photo.hidden = !isPhoto;
  if (isPhoto) appendImage(photo, question.image, "Фотография к вопросу", "question-image");
  answerPhotoImage.replaceChildren();
  answerPhoto.hidden = !showAnswerPhoto;
  if (showAnswerPhoto) {
    appendImage(answerPhotoImage, question.answerImage, "Фотография ответа", "question-image");
  }
  photos.hidden = !isPhoto && !showAnswerPhoto;
  questionView.classList.toggle("choice", hasOptions && !showSlides && !showAnswerPhoto);
  questionView.classList.toggle("slideshow", showSlides);
  questionView.classList.toggle("photo-question", !photos.hidden);
  previous.disabled = index === first;
  next.textContent = "Далее";
  const exitReview = byId("exit-block-review");
  exitReview.hidden = !blockReview || last;
  if (blockReview) {
    exitReview.textContent = end < questions.length ? "Продолжить квиз" : "К финалу";
    if (last) next.textContent = exitReview.textContent;
  } else if (last) {
    next.textContent = reviewing ? "К финалу" : "Завершить";
  }
  timeoutView.hidden = true;
  questionView.hidden = false;
  fitChoiceQuestion();
  questionView.scrollTop = 0;
  if (!reviewing) {
    const now = Date.now();
    const total = question.seconds * 1000;
    deadline = now + total;
    if (showSlides) {
      const leadIn = Math.min(4000, total / 5);
      const available = total - leadIn;
      const count = question.options.length;
      const rounds = Math.ceil(available / (6000 * count));
      slideshow = { options, startsAt: now + leadIn, duration: available / (rounds * count), current: -1 };
    }
    interval = setInterval(updateTimer, 100);
    updateTimer();
  }
  if (!questionView.hidden) prompt.focus({ preventScroll: true });
}

if (typeof ResizeObserver === "function") {
  new ResizeObserver(fitChoiceQuestion).observe(questionView);
}

start.addEventListener("click", () => {
  reviewing = false;
  index = 0;
  intro.hidden = true;
  announceBlock();
});

byId("start-block").addEventListener("click", () => {
  if (blockIntro.hidden) return;
  blockIntro.hidden = true;
  game.hidden = false;
  showQuestion();
});

byId("review-previous-block").addEventListener("click", () => {
  if (!blockIntro.hidden && index > 0) openBlockReview(index);
});

byId("review-last-block").addEventListener("click", () => {
  if (!finish.hidden) openBlockReview(questions.length);
});

byId("exit-block-review").addEventListener("click", exitBlockReview);

previous.addEventListener("click", () => {
  if (game.hidden || index === (blockReview?.first ?? 0)) return;
  index -= 1;
  showQuestion();
});

next.addEventListener("click", () => {
  if (game.hidden) return;
  if (blockReview && index + 1 === blockReview.end) {
    exitBlockReview();
    return;
  }
  if (index + 1 < questions.length) {
    const currentBlock = questions[index].block;
    index += 1;
    if (!reviewing && questions[index].block !== currentBlock) {
      announceBlock();
    } else {
      showQuestion();
    }
    return;
  }
  showFinish();
});

byId("review").addEventListener("click", () => {
  reviewing = true;
  index = 0;
  finish.hidden = true;
  game.hidden = false;
  showQuestion();
});

byId("return-to-question").addEventListener("click", () => {
  reviewing = false;
  index = questions.length - 1;
  finish.hidden = true;
  game.hidden = false;
  showQuestion();
});

byId("restart").addEventListener("click", () => {
  finish.hidden = true;
  intro.hidden = false;
  progress.textContent = "";
  start.focus();
});

try {
  questions = readConfig(window.QUIZ_CONFIG);
  showQuizSettings(window.QUIZ_SETTINGS);
  byId("summary").textContent = `Блоков · ${window.QUIZ_CONFIG.length}    /    Вопросов · ${questions.length}`;
  start.disabled = false;
} catch (error) {
  const errorView = byId("error");
  errorView.textContent = error.message;
  errorView.hidden = false;
}
