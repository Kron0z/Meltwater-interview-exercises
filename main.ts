import { ClassifiedDocuments } from "./classified-documents";

const classifiedDocuments = new ClassifiedDocuments()

const wordsAndPhrases = "Hello world “Boston Red Sox”, ‘Pepperoni Pizza’, ‘Cheese Pizza’, beer'";

const documentText = "Hello world, my name is Alvaro and I'm from “Boston Red Sox” and I really like the Pepperoni Pizza";
const part1 = classifiedDocuments.redact(wordsAndPhrases,documentText);
const part2 = classifiedDocuments.unredact(part1.key, part1.document);
