const mainMenuKeyboard = (isAdmin = false, isCurator = false) => {
    const keyboard = [
        ['📋 Задачи'],
    ];

    // Добавляем кнопку для админов
    if (isAdmin) {
        keyboard.push(['👨‍💻 Панель администратора']);
    }
    if (isCurator) {
        keyboard.push(['📢 Рассылка группе']);
        keyboard.push(['📚 Управление предметами']);
    }

    return {
        reply_markup: {
            keyboard: keyboard,
            resize_keyboard: true
        }
    };
};

const adminMenuKeyboard = () => {
    return {
        reply_markup: {
            keyboard: [
                ['📋 Заявки на группы', '📚 Заявки на предметы'],
                ['👥 Управление ролями', '🔙 Главное меню']
            ],
            resize_keyboard: true
        }
    };
};

const groupSelectionKeyboard = (groups, page = 1, totalPages = 1) => {
    const buttonsPerPage = 8;
    const start = (page - 1) * buttonsPerPage;
    const end = start + buttonsPerPage;
    const paginatedGroups = groups.slice(start, end);

    const buttons = paginatedGroups.map(group => ([
        { text: group.name, callback_data: `select_group_${group.id}` }
    ]));

    // Добавляем кнопки пагинации
    const paginationButtons = [];
    if (page > 1) {
        paginationButtons.push({ text: '◀️ Назад', callback_data: `groups_page_${page - 1}` });
    }
    if (end < groups.length) {
        paginationButtons.push({ text: 'Вперед ▶️', callback_data: `groups_page_${page + 1}` });
    }
    if (paginationButtons.length > 0) {
        buttons.push(paginationButtons);
    }

    // Добавляем кнопку "Добавить группу"
    buttons.push([{ text: '➕ Добавить группу', callback_data: 'request_new_group' }]);

    return {
        reply_markup: {
            inline_keyboard: buttons
        }
    };
};

const tasksMenuKeyboard = () => {
    return {
        reply_markup: {
            keyboard: [
                ['📌 Мои задачи', '➕ Добавить задачу'],
                ['✅ Отметить выполненной', '🔙 Назад']
            ],
            resize_keyboard: true
        }
    };
};

const taskTypeKeyboard = () => {
    return {
        reply_markup: {
            inline_keyboard: [
                [
                    { text: '👤 Личная задача', callback_data: 'task_type_personal' },
                    { text: '👥 Для всей группы', callback_data: 'task_type_group' }
                ],
                [{ text: '❌ Отменить', callback_data: 'cancel_action' }]
            ]
        }
    };
};

const cancelKeyboard = () => {
    return {
        reply_markup: {
            keyboard: [['❌ Отменить']],
            resize_keyboard: true
        }
    };
};

module.exports = {
    mainMenuKeyboard,
    adminMenuKeyboard,
    groupSelectionKeyboard,
    cancelKeyboard,
    tasksMenuKeyboard,
    taskTypeKeyboard
};