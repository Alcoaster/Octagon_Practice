const { Task, Subject, UserGroup, SubjectRequest, User } = require('../models');
const Pagination = require('../utils/pagination');
const adminController = require('../controllers/adminController');
const userController = require('../controllers/userController');
class TaskController {
  // Получение задач пользователя с пагинацией
  async getUserTasksPage(userId, groupId, page = 1, limit = 5) {
    const offset = (page - 1) * limit;
    const { count, rows } = await Task.findAndCountAll({
        where: { userId, groupId }, // Добавляем groupId
        include: [{ model: Subject, as: 'subject' }],
        order: [
            ['isCompleted', 'ASC'],
            ['deadline', 'ASC']
        ],
        limit,
        offset
    });

    return {
        tasks: rows,
        totalPages: Math.ceil(count / limit),
        currentPage: page,
        totalCount: count
    };
  }
  async isCurator(userId, groupId) {
        try {
            const userGroup = await UserGroup.findOne({
                where: {
                    userId: userId,
                    groupId: groupId,
                    role: ['curator', 'admin']
                }
            });
            return !!userGroup;
        } catch (error) {
            console.error('❌ Ошибка в isCurator:', error);
            return false;
        }
    }
    async getUserTasks(userId, groupId) {
        return await Task.findAll({
            where: { userId, groupId },
            include: [{ model: Subject, as: 'subject' }],
            order: [
                ['isCompleted', 'ASC'],
                ['deadline', 'ASC']
            ]
        });
    }
  // Отправка списка задач с пагинацией
  async sendTasksList(bot, chatId, userId, groupId, page = 1) {
    const { tasks, totalPages, totalCount } = await this.getUserTasksPage(userId, groupId, page);
    const allTasks = await this.getUserTasks(userId, groupId);
    console.log('🔍 Проверка задач:');
    console.log('Количество задач:', tasks.length);
    if (tasks.length > 0) {
        console.log('Первая задача:', tasks[0].toJSON()); 
        console.log('ID первой задачи:', tasks[0].id);
        console.log('Есть ли id:', !!tasks[0].id);
    } else {
        console.log('Нет задач для показа');
    }
     console.log('📊 Данные для пагинации:', {
        tasks: tasks.length,
        totalPages,
        totalCount,
        page
    });
    const keyboard = Pagination.createPaginationKeyboard(
    allTasks,
    page,
    5,
    'task', // префикс для выбора задачи
    (task) => ({
        text: `${task.isCompleted ? '✅' : '⏳'} ${task.title} - ${new Date(task.deadline).toLocaleDateString()}`,
        callback_data: `task_${task.id}` // для выбора задачи: task_1, task_2
    }));
    const text = Pagination.createPaginationText(
      'Ваши задачи:',
      page,
      totalPages,
      totalCount
    ) + '\n\n' + this.formatTasksList(tasks);

    await bot.sendMessage(chatId, text, {
      parse_mode: 'Markdown',
      ...keyboard
    });
  }

  async startAddTaskProcess(user, bot, chatId, isGroupTask=false) {
        try {
            // Получаем предметы группы
            const subjects = await Subject.findAll({ 
                where: { groupId: user.currentGroupId, status: 'approved' } 
            });

            const isCurator = await this.isCurator(user.id, user.currentGroupId);

            // Создаем кнопки предметов
            const subjectButtons = subjects.map(subj => [
                { text: subj.name, callback_data: `add_task_subject_${subj.id}` }
            ]);

            // Добавляем кнопки управления для кураторов
            const managementButtons = [];
            if (isCurator) {
                managementButtons.push(
                    ...subjects.map(subj => [
                        { text: `❌ Удалить ${subj.name}`, callback_data: `delete_subject_${subj.id}` }
                    ])
                );
            }
            await userController.setUserState(user.telegramId, {
                action: 'adding_task',
                step: 'waiting_for_subject',
                isGroupTask: isGroupTask
            });
            const keyboard = {
                reply_markup: {
                    inline_keyboard: [
                        ...subjectButtons,
                        [{ text: '➕ Новый предмет', callback_data: 'add_new_subject' }],
                        ...managementButtons,
                        [{ text: '❌ Отменить', callback_data: 'cancel_action' }]
                    ]
                }
            };

            const taskType = isGroupTask ? 'групповой' : 'личной';

            await bot.sendMessage(chatId, `📚 Выберите предмет для ${taskType} задачи:`, keyboard);
        } catch (error) {
            console.error('❌ Ошибка в startAddTaskProcess:', error);
            throw error;
        }
    }

    /**
     * Создать задачу
     */
    async createTask(taskData) {
    try {
        // Проверяем права если это групповая задача
        if (taskData.isGroupTask) {
            const userGroup = await UserGroup.findOne({
                where: {
                    userId: taskData.userId,
                    groupId: taskData.groupId,
                    role: ['curator', 'admin']
                }
            });
            
            if (!userGroup) {
                // Обычный пользователь - отправляем на модерацию
                taskData.status = 'pending';
            } else {
                // Куратор - сразу одобряем
                taskData.status = 'approved';
            }
        } else {
            // Личная задача - сразу одобряем
            taskData.status = 'approved';
        }

        return await Task.create(taskData);
    } catch (error) {
        console.error('❌ Ошибка в createTask:', error);
        throw error;
    }
}

    /**
     * Отметить задачу как выполненную
     */
    async markTaskCompleted(taskId) {
        try {
            const task = await Task.findByPk(taskId);
            if (!task) throw new Error('Задача не найдена');

            await task.update({ 
                isCompleted: true,
                completedAt: new Date() // Добавляем время выполнения
            });
            return task;
        } catch (error) {
            console.error('❌ Ошибка в markTaskCompleted:', error);
            throw error;
        }
    }

    /**
     * Получить задачу по ID
     */
    async getTaskById(taskId) {
          try {
              return await Task.findByPk(taskId, {
                  include: [{ model: Subject, as: 'subject' }]
              });
          } catch (error) {
              console.error('❌ Ошибка в getTaskById:', error);
              throw error;
          }
      }
        /**
     * Создать новый предмет
     */
    async createSubject(subjectData) {
        try {
            return await Subject.create(subjectData);
        } catch (error) {
            console.error('❌ Ошибка в createSubject:', error);
            throw error;
        }
    }
    async showTaskDetails(bot, chatId, taskId) {
        try {
            const task = await this.getTaskById(taskId);
            if (!task) {
                await bot.sendMessage(chatId, '❌ Задача не найдена');
                return;
            }

            const text = `📋 *${task.title}*\n\n` +
                        `📅 *Дедлайн:* ${new Date(task.deadline).toLocaleDateString()}\n` +
                        `📚 *Предмет:* ${task.subject?.name || 'Без предмета'}\n` +
                        `✅ *Статус:* ${task.isCompleted ? 'Выполнено' : 'В процессе'}\n\n` +
                        `📄 *Описание:*\n${task.description || 'Нет описания'}`;

            await bot.sendMessage(chatId, text, { parse_mode: 'Markdown' });
        } catch (error) {
            console.error('❌ Ошибка в showTaskDetails:', error);
            throw error;
        }
    }

    /**
     * Обработка добавления нового предмета
     */
    async handleNewSubjectRequest(user, subjectName, bot, chatId) {
        try {
            // Проверяем, является ли пользователь куратором
            const isCurator = await this.isCurator(user.id, user.currentGroupId);
            
            if (isCurator) {
                // Куратор - сразу создаем предмет
                const subject = await this.createSubject({
                    name: subjectName,
                    groupId: user.currentGroupId,
                    status: 'approved',
                    addedBy: user.id
                });
                return { status: 'approved', subject: subject };
            } else {
                // Обычный пользователь - создаем заявку
                const subjectRequest = await SubjectRequest.create({
                    name: subjectName,
                    userId: user.id,
                    groupId: user.currentGroupId,
                    status: 'pending'
                });
                return { status: 'pending', request: subjectRequest };
            }
        } catch (error) {
            console.error('❌ Ошибка в handleNewSubjectRequest:', error);
            throw error;
        }
    }
    /**
     * Удалить предмет (только для кураторов)
     */
    async deleteSubject(userId, subjectId) {
        try {
            // Получаем предмет
            const subject = await Subject.findByPk(subjectId);
            if (!subject) throw new Error('Предмет не найден');

            // Проверяем права куратора
            const isCurator = await this.isCurator(userId, subject.groupId);
            if (!isCurator) throw new Error('Недостаточно прав для удаления предмета');

            // Удаляем предмет
            await subject.destroy();
            return true;
        } catch (error) {
            console.error('❌ Ошибка в deleteSubject:', error);
            throw error;
        }
    }
    
    async handleNewSubjectRequest(user, subjectName, bot, chatId) {
        try {
            const isCurator = await adminController.isCurator(user.id, user.currentGroupId);
            
            if (isCurator) {
                // Куратор - сразу создаем предмет
                const subject = await this.createSubject({
                    name: subjectName,
                    groupId: user.currentGroupId,
                    status: 'approved',
                    addedBy: user.id
                });
                return subject;
            } else {
                // Обычный пользователь - создаем заявку
                const subjectRequest = await SubjectRequest.create({
                    name: subjectName,
                    userId: user.id,
                    groupId: user.currentGroupId,
                    status: 'pending'
                });
                return { status: 'pending', request: subjectRequest };
            }
        } catch (error) {
            console.error('❌ Ошибка в handleNewSubjectRequest:', error);
            throw error;
        }
    }
    /**
     * Уведомить кураторов о задаче на модерации
     */
    async notifyCuratorsAboutPendingTask(task, bot) {
        try {
            // Находим всех кураторов группы
            const curators = await UserGroup.findAll({
                where: {
                    groupId: task.groupId,
                    role: ['curator', 'admin']
                },
                include: [{ model: User, as: 'user' }]
            });

            // Получаем данные автора задачи
            const author = await User.findByPk(task.userId);
            if (!author) {
                console.error('❌ Автор задачи не найден');
                return;
            }

            const taskText = `📋 *Новая задача на модерацию:*\n\n` +
                            `📝 ${task.title}\n` +
                            `📅 Дедлайн: ${new Date(task.deadline).toLocaleDateString()}\n` +
                            `👤 От: ${author.firstName} ${author.lastName || ''}\n\n` + // Используем author вместо task.user
                            `Выберите действие:`;

            const keyboard = {
                reply_markup: {
                    inline_keyboard: [
                        [
                            { text: '✅ Одобрить', callback_data: `approve_task_${task.id}` },
                            { text: '❌ Отклонить', callback_data: `reject_task_${task.id}` }
                        ]
                    ]
                }
            };

            // Отправляем уведомление всем кураторам
            for (const curator of curators) {
                if (curator.user && curator.user.telegramId) {
                    await bot.sendMessage(curator.user.telegramId, taskText, {
                        parse_mode: 'Markdown',
                        ...keyboard
                    });
                }
            }
        } catch (error) {
            console.error('❌ Ошибка при уведомлении кураторов:', error);
        }
    }
    /**
     * Распределить одобренную групповую задачу всем участникам
     */
    async distributeGroupTask(task, bot) {
        try {
            const groupUsers = await UserGroup.findAll({
                where: { groupId: task.groupId },
                include: [{ model: User, as: 'user' }]
            });
            
            const taskText = `📋 *Новая групповая задача:*\n\n` +
                            `📝 ${task.title}\n` +
                            `📅 Дедлайн: ${new Date(task.deadline).toLocaleDateString()}\n` +
                            `📚 Предмет: ${task.subject?.name || 'Без предмета'}\n` +
                            (task.description ? `📄 Описание: ${task.description}\n` : '');
            
            // Создаем копию задачи для каждого пользователя
            for (const userGroup of groupUsers) {
                if (userGroup.user.id !== task.userId) { // Не создаем для автора
                    await Task.create({
                        title: task.title,
                        description: task.description,
                        deadline: task.deadline,
                        userId: userGroup.user.id,
                        groupId: task.groupId,
                        subjectId: task.subjectId,
                        isGroupTask: true,
                        status: 'approved'
                    });
                    
                    // Отправляем уведомление
                    if (userGroup.user.telegramId) {
                        await bot.sendMessage(userGroup.user.telegramId, taskText, {
                            parse_mode: 'Markdown'
                        });
                    }
                }
            }
        } catch (error) {
            console.error('❌ Ошибка при рассылке групповой задачи:', error);
        }
    }
  // Форматирование списка задач
    formatTasksList(tasks) {
        return tasks.map(task => 
      `${task.isCompleted ? '✅' : '⏳'} *${task.title}*\n` +
      `📅 ${new Date(task.deadline).toLocaleDateString()}\n` +
      `📚 ${task.subject?.name || 'Без предмета'}\n` +
      `${task.description ? `📝 ${task.description}\n` : ''}` +
      `---`
    ).join('\n');
  }
}

module.exports = new TaskController();