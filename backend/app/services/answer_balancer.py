import random
from app.models.schemas import QuizQuestion


def balance_answer_distribution(questions: list[QuizQuestion]) -> list[QuizQuestion]:
    """
    Balances correct_index distribution (~25% A, 25% B, 25% C, 25% D) across all
    multiple-choice questions with >= 3 options. True/False questions keep their order.
    """
    mcq_indices = [
        i
        for i, q in enumerate(questions)
        if q.question_type == "mcq" and len(q.options) >= 3
    ]
    if not mcq_indices:
        return questions

    # Build a balanced pool of target slots (0, 1, 2, 3, ...) and shuffle cleanly
    # Group by option count (typically 4)
    by_opt_count: dict[int, list[int]] = {}
    for idx in mcq_indices:
        n_opts = len(questions[idx].options)
        by_opt_count.setdefault(n_opts, []).append(idx)

    balanced = [q.model_copy(deep=True) for q in questions]

    for n_opts, q_indices in by_opt_count.items():
        target_slots: list[int] = []
        full_cycles, remainder = divmod(len(q_indices), n_opts)
        for _ in range(full_cycles):
            cycle = list(range(n_opts))
            random.shuffle(cycle)
            target_slots.extend(cycle)
        if remainder:
            rem_slots = list(range(n_opts))
            random.shuffle(rem_slots)
            target_slots.extend(rem_slots[:remainder])

        for q_idx, target_slot in zip(q_indices, target_slots):
            q = balanced[q_idx]
            orig_correct = q.correct_index
            if orig_correct < 0 or orig_correct >= len(q.options):
                orig_correct = 0

            correct_text = q.options[orig_correct]
            distractors = [opt for i, opt in enumerate(q.options) if i != orig_correct]
            random.shuffle(distractors)

            new_options = distractors[:target_slot] + [correct_text] + distractors[target_slot:]
            q.options = new_options
            q.correct_index = target_slot

    return balanced
