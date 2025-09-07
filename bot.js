const TelegramBot = require('node-telegram-bot-api');
const Pagination = require('./utils/pagination');
const dotenv = require('dotenv');
const { sequelize } = require('./models');
const { mainMenuKeyboard, adminMenuKeyboard, tasksMenuKeyboard, taskTypeKeyboard, groupSelectionKeyboard, cancelKeyboard } = require('./utils/botActions');
const userController = require('./controllers/userController');
const groupController = require('./controllers/groupController');
const taskController = require('./controllers/taskController');
const adminController = require('./controllers/adminController');
const createAdmin = require('./scripts/createAdmin');

dotenv.config();

// Проверка наличия токена
if (!process.env.BOT_TOKEN) {
  console.error('❌ BOT_TOKEN is required in .env file');
  process.exit(1);
}

// Инициализация бота
const bot = new TelegramBot(process.env.BOT_TOKEN, { 
  polling: true,
  request: {
    proxy: process.env.PROXY_URL // если нужен прокси
  }
});

console.log('🤖 Бот запущен...');

// Инициализация базы данных
const initDatabase = async () => {
  try {
    await sequelize.authenticate();
    console.log('✅ Database connection established');

    // Синхронизация моделей (используйте force: true только для разработки!)
    await sequelize.sync({ force: false });
    console.log('✅ Database synced');

    await new Promise(resolve => setTimeout(resolve, 2000));

    await createAdmin();
    console.log('✅ Admin user ready');
  } catch (error) {
    console.error('❌ Database connection failed:', error);
    process.exit(1);
  }
};
// Функция обновления меню
const updateMenu = async (chatId, userTelegramId) => {
    try {
        const user = await userController.getUser(userTelegramId);
        if (!user) return;

        const isAdmin = await adminController.isAdmin(user.id);
        const isCurator = await adminController.isCurator(user.id, user.currentGroupId);
        
        await bot.sendMessage(chatId, '🔄 Меню обновлено', mainMenuKeyboard(isAdmin, isCurator));
    } catch (error) {
        console.error('❌ Ошибка обновления меню:', error);
    }
};
// Обработка команды /start
bot.onText(/\/start/, async (msg) => {
  const chatId = msg.chat.id;
  const userTelegramId = msg.from.id;

  try {
    console.log(`👤 Новый пользователь: ${msg.from.first_name} (${userTelegramId})`);

    // Регистрируем или находим пользователя
    const user = await userController.findOrCreateUser({
      telegramId: userTelegramId,
      firstName: msg.from.first_name,
      lastName: msg.from.last_name || '',
      username: msg.from.username || ''
    });

    // Получаем текущую группу пользователя
    const currentGroup = await userController.getCurrentGroup(userTelegramId);

    // Проверяем, является ли пользователь админом
    console.log(`🔍 Проверка прав для user ID: ${user.id}`);
    const isAdmin = await adminController.isAdmin(user.id);
    console.log(`👮‍♂️ Результат проверки прав: ${isAdmin}`);

    let isCurator = false;
    if (user.currentGroupId) {
        isCurator = await adminController.isCurator(user.id, user.currentGroupId);
        console.log(`🎓 Пользователь является куратором: ${isCurator}`);
    } else {
        console.log('⚠️ У пользователя не выбрана группа');
    }
    if (currentGroup) {
      bot.sendMessage(chatId, `🎓 Добро пожаловать назад, ${msg.from.first_name}!\nВаша группа: ${currentGroup.name}`, 
        mainMenuKeyboard(isAdmin,isCurator));
    } else {
      // Предлагаем выбрать группу
      bot.sendMessage(chatId, `👋 Привет, ${msg.from.first_name}!\nЯ твой университетский помощник!`, {
        reply_markup: {
          remove_keyboard: true
        }
      });
      
      // Отправляем список групп
      await groupController.sendGroupsList(bot, chatId, 1);
    }
  } catch (error) {
    console.error('Error in /start command:', error);
    bot.sendMessage(chatId, '❌ Произошла ошибка. Попробуйте позже.');
  }
});

// Обработка callback_query (пагинация и действия)
bot.on('callback_query', async (callbackQuery) => {
  const message = callbackQuery.message;
  const chatId = message.chat.id;
  const data = callbackQuery.data;
  const userTelegramId = callbackQuery.from.id;

  try {
    console.log(`🔘 Callback: ${data} from ${userTelegramId}`);

    // Сначала получаем пользователя из базы
    const user = await userController.getUser(userTelegramId);
    if (!user) {
      console.error('❌ Пользователь не найден');
      return bot.answerCallbackQuery(callbackQuery.id, { text: 'Ошибка: пользователь не найден' });
    }

    // Отмена действия
    if (data === 'cancel_action') {
      await userController.clearUserState(userTelegramId);
      await bot.deleteMessage(chatId, message.message_id);
      const isAdmin = await adminController.isAdmin(user.id);
      const isCurator = await adminController.isCurator(user.id,user.currentGroupId);
      await bot.sendMessage(chatId, '❌ Действие отменено.', mainMenuKeyboard(isAdmin,isCurator));
      return bot.answerCallbackQuery(callbackQuery.id);
    }

    // Обработка заявок на группы
    if (data.startsWith('group_request_')) {
      const paginationData = Pagination.handlePaginationCallback(data, 'group_request');
      
      if (paginationData) {
          if (paginationData.action === 'page') {
              await groupController.sendPendingRequestsList(bot, chatId, paginationData.data);
          } else if (paginationData.action === 'select') {
              // ✅ ПРАВИЛЬНО: это модерация заявки
              await adminController.handleGroupRequestSelection(user.id, paginationData.data, bot, chatId);
          }
          return bot.answerCallbackQuery(callbackQuery.id);
      }
  }
    // Управление ролями
  if (data === 'manage_roles') {
      await adminController.showRoleManagementMenu(bot, chatId, user.id);
      return bot.answerCallbackQuery(callbackQuery.id);
  }

  if (data.startsWith('manage_roles_group_')) {
      const groupId = parseInt(data.split('_').pop());
      await adminController.showGroupUsersMenu(bot, chatId, groupId);
      return bot.answerCallbackQuery(callbackQuery.id);
  }
    // Обработка выбора "По ID пользователя"
  if (data === 'manage_roles_by_id') {
      await adminController.showAllUsersForRoleManagement(bot, chatId);
      return bot.answerCallbackQuery(callbackQuery.id);
  }

  // Обработка выбора конкретного пользователя по ID
  if (data.startsWith('select_user_id_')) {
      const telegramId = parseInt(data.split('_').pop());
      const selectedUser = await userController.getUser(telegramId);
      
      if (selectedUser) {
          if (selectedUser.getCurrentGroup) {
              await adminController.showRoleSelectionMenu(bot, chatId, selectedUser.id, selectedUser.currentGroupId);
          } else {
              await bot.sendMessage(chatId, '❌ Сначала выберите группу в главном меню!');
          }
      } else {
          await bot.sendMessage(chatId, '❌ Пользователь не найден!');
      }
      return bot.answerCallbackQuery(callbackQuery.id);
  }
  // Обработка пагинации списка пользователей
  if (data.startsWith('user_id_page_')) {
      const page = parseInt(data.split('_').pop());
      await adminController.showAllUsersForRoleManagement(bot, chatId, page);
      return bot.answerCallbackQuery(callbackQuery.id);
  }

  // Обработка выбора пользователя из списка
  if (data.startsWith('user_id_')) {
      const paginationData = Pagination.handlePaginationCallback(data, 'user_id');
      
      if (paginationData && paginationData.action === 'select') {
          try {
              // Используем userController вместо прямого доступа к модели
              const selectedUser = await userController.getUserById(paginationData.data);
              
              if (selectedUser) {
                  // Получаем текущую группу администратора
                  const adminUser = await userController.getUser(userTelegramId);
                  
                  if (adminUser && adminUser.currentGroupId) {
                      await adminController.showRoleSelectionMenu(bot, chatId, selectedUser.id, adminUser.currentGroupId);
                  } else {
                      await bot.sendMessage(chatId, '❌ Сначала выберите группу в главном меню!');
                  }
              } else {
                  await bot.sendMessage(chatId, '❌ Пользователь не найден!');
              }
          } catch (error) {
              console.error('❌ Ошибка при выборе пользователя:', error);
              await bot.sendMessage(chatId, '❌ Ошибка при выборе пользователя');
          }
      }
      return bot.answerCallbackQuery(callbackQuery.id);
  }

    // Выбор пользователя для выдачи роли
    if (data.startsWith('select_user_')) {
        const parts = data.split('_');
        const userId = parseInt(parts[2]);
        const groupId = parseInt(parts[3]);
        
        await adminController.showRoleSelectionMenu(bot, chatId, userId, groupId);
        return bot.answerCallbackQuery(callbackQuery.id);
    }

    // Выдача роли
    if (data.startsWith('set_role_')) {
        const parts = data.split('_');
        const role = parts[2]; // member, curator, admin
        const userId = parseInt(parts[3]);
        const groupId = parseInt(parts[4]);
        

        try {
            await adminController.assignRole(user.id, userId, groupId, role);
        
            await bot.sendMessage(chatId, `✅ Роль "${role}" успешно выдана пользователю!`);

            if (userId === user.id) {
                await updateMenu(chatId, userTelegramId);
                const isAdmin = await adminController.isAdmin(user.id);
                const isCurator = await adminController.isCurator(user.id, user.currentGroupId);
                await bot.sendMessage(chatId, '🔄 Меню обновлено', mainMenuKeyboard(isAdmin, isCurator));
            }
        } catch (error) {
            await bot.sendMessage(chatId, `❌ Ошибка: ${error.message}`);
        }
        return bot.answerCallbackQuery(callbackQuery.id);
    }

  // Назад к управлению ролями
  if (data === 'back_to_role_management') {
      await adminController.showRoleManagementMenu(bot, chatId, user.id);
      return bot.answerCallbackQuery(callbackQuery.id);
  }
  // Обработка пагинации групп
    if (data.startsWith('group_')) {
      const paginationData = Pagination.handlePaginationCallback(data, 'group');
      
      if (paginationData) {
        if (paginationData.action === 'page') {
          const groups = await groupController.getApprovedGroups();
          const keyboard = Pagination.createPaginationKeyboard(
            groups, 
            paginationData.data, 
            8, 
            'group',
            (group) => ({ text: group.name })
          );
          
          const text = Pagination.createPaginationText(
            'Выберите вашу группу:', 
            paginationData.data, 
            Math.ceil(groups.length / 8), 
            groups.length
          );
          
          await bot.editMessageText(text, {
            chat_id: chatId,
            message_id: message.message_id,
            parse_mode: 'Markdown',
            ...keyboard
          });
        } else if (paginationData.action === 'select') {
          await userController.setUserGroup(userTelegramId, paginationData.data);
          await bot.deleteMessage(chatId, message.message_id);
          const isAdmin = await adminController.isAdmin(user.id);
          const isCurator = await adminController.isCurator(user.id,user.currentGroupId);
          await bot.sendMessage(chatId, '✅ Группа успешно выбрана!', mainMenuKeyboard(isAdmin,isCurator));
        }
        return bot.answerCallbackQuery(callbackQuery.id);
      }
    }
        // Обработка добавления нового предмета
    if (data === 'add_new_subject') {
        await bot.sendMessage(chatId, '📚 Введите название нового предмета:', {
            reply_markup: {
                keyboard: [['❌ Отменить']],
                resize_keyboard: true
            }
        });
        
        // Устанавливаем состояние для добавления предмета
        await userController.setUserState(userTelegramId, {
            action: 'adding_subject',
            step: 'waiting_for_subject_name'
        });
        return bot.answerCallbackQuery(callbackQuery.id);
    }
    // Одобрение заявки
    if (data.startsWith('approve_request_')) {
      const requestId = parseInt(data.split('_').pop());
      await adminController.handleApproveRequest(user.id, requestId, bot, chatId);
      return bot.answerCallbackQuery(callbackQuery.id);
    }

    // Отклонение заявки
    if (data.startsWith('reject_request_')) {
      const requestId = parseInt(data.split('_').pop());
      await adminController.handleRejectRequest(user.id, requestId, bot, chatId);
      return bot.answerCallbackQuery(callbackQuery.id);
    }

    // Назад к списку заявок
    if (data === 'back_to_requests') {
      await bot.deleteMessage(chatId, message.message_id);
      await groupController.sendPendingRequestsList(bot, chatId, 1);
      return bot.answerCallbackQuery(callbackQuery.id);
    }

    if (data.startsWith('approved_request_')) {
      const paginationData = Pagination.handlePaginationCallback(data, 'approved_request');
      
      if (paginationData) {
          if (paginationData.action === 'page') {
              await groupController.sendApprovedRequestsList(bot, chatId, paginationData.data);
          }
          return bot.answerCallbackQuery(callbackQuery.id);
      }
  }
    // Кнопка "Добавить группу"
    if (data === 'request_new_group') {
      await bot.deleteMessage(chatId, message.message_id);
      await bot.sendMessage(chatId, '📝 Введите название новой группы:', {
        reply_markup: {
          keyboard: [['❌ Отменить']],
          resize_keyboard: true
        }
      });
      
      // Устанавливаем состояние пользователя
      await userController.setUserState(userTelegramId, {
        action: 'adding_group',
        step: 'waiting_for_group_name'
      });
      return bot.answerCallbackQuery(callbackQuery.id);
    }

    // Главное меню
    if (data === 'back_to_main') {
      await bot.deleteMessage(chatId, message.message_id);
      const isAdmin = await adminController.isAdmin(user.id);
      const isCurator = await adminController.isCurator(user.id,user.currentGroupId);
      await bot.sendMessage(chatId, '📋 Главное меню:', mainMenuKeyboard(isAdmin,isCurator));
    }

    // Обработка ПАГИНАЦИИ задач
    if (data.startsWith('task_page_')) {
        const page = parseInt(data.split('_').pop());
        const user = await userController.getUser(userTelegramId);
        await taskController.sendTasksList(bot, chatId, user.id, user.currentGroupId, page);
        return bot.answerCallbackQuery(callbackQuery.id);
    }

    // Обработка ВЫБОРА КОНКРЕТНОЙ задачи
    if (data.startsWith('task_')) {
        const taskId = parseInt(data.split('_').pop());
        if (!isNaN(taskId)) {
            await taskController.showTaskDetails(bot, chatId, taskId);
            return bot.answerCallbackQuery(callbackQuery.id);
        }
    }

    // Добавление задачи
    if (data === 'add_task') {
        const user = await userController.getUser(userTelegramId);
        await taskController.startAddTaskProcess(user, bot, chatId);
        return bot.answerCallbackQuery(callbackQuery.id);
    }

    // Выбор предмета для задачи
    if (data.startsWith('add_task_subject_')) {
        const subjectId = parseInt(data.split('_').pop());
        
        // Сохраняем выбор предмета и переходим к вводу названия
        await userController.setUserState(userTelegramId, {
            action: 'adding_task',
            step: 'waiting_for_title',
            subjectId: subjectId,
            isGroupTask: user.state?.isGroupTask || false // Сохраняем тип задачи
        });
        
        await bot.sendMessage(chatId, '📝 Введите название задачи:');
        return bot.answerCallbackQuery(callbackQuery.id);
    }
        // Заявки на предметы
    if (data.startsWith('subject_request_')) {
        const paginationData = Pagination.handlePaginationCallback(data, 'subject_request');
        
        if (paginationData) {
            if (paginationData.action === 'page') {
                await adminController.showPendingSubjectRequests(bot, chatId, paginationData.data);
            } else if (paginationData.action === 'select') {
                await adminController.showSubjectRequestModerationMenu(bot, chatId, paginationData.data);
            }
            return bot.answerCallbackQuery(callbackQuery.id);
        }
    }

    // Одобрение заявки на предмет
    if (data.startsWith('approve_subject_')) {
        const requestId = parseInt(data.split('_').pop());
        await adminController.approveSubjectRequest(requestId, user.id);
        await bot.sendMessage(chatId, '✅ Предмет одобрен и добавлен!');
        return bot.answerCallbackQuery(callbackQuery.id);
    }
    // Одобрение задачи
    if (data.startsWith('approve_task_')) {
        const taskId = parseInt(data.split('_').pop());
        
        try {
            // 1. Находим задачу
            const task = await taskController.getTaskById(taskId);
            if (!task) throw new Error('Задача не найдена');

            // 2. Проверяем права куратора
            const isCurator = await adminController.isCurator(user.id, task.groupId);
            if (!isCurator) {
                await bot.answerCallbackQuery(callbackQuery.id, { text: '❌ Недостаточно прав' });
                return;
            }

            // 3. Одобряем задачу
            await task.update({ status: 'approved' });
            
            // 4. Рассылаем задачу всем участникам группы
            await taskController.distributeGroupTask(task, bot);
            
            // 5. Уведомляем куратора
            await bot.sendMessage(chatId, '✅ Задача одобрена и добавлена группе!');
            await bot.deleteMessage(chatId, message.message_id);
            
        } catch (error) {
            console.error('❌ Ошибка при одобрении задачи:', error);
            await bot.answerCallbackQuery(callbackQuery.id, { text: '❌ Ошибка' });
        }
        return;
    }

    // Отклонение задачи
    if (data.startsWith('reject_task_')) {
        const taskId = parseInt(data.split('_').pop());
        
        try {
            const task = await taskController.getTaskById(taskId);
            if (!task) throw new Error('Задача не найдена');

            // Проверяем права куратора
            const isCurator = await adminController.isCurator(user.id, task.groupId);
            if (!isCurator) {
                await bot.answerCallbackQuery(callbackQuery.id, { text: '❌ Недостаточно прав' });
                return;
            }

            // Удаляем задачу
            await task.destroy();
            
            // Уведомляем автора
            await bot.sendMessage(task.user.telegramId, 
                `❌ Ваша групповая задача "${task.title}" была отклонена куратором.`
            );
            
            await bot.sendMessage(chatId, '❌ Задача отклонена!');
            await bot.deleteMessage(chatId, message.message_id);
            
        } catch (error) {
            console.error('❌ Ошибка при отклонении задачи:', error);
            await bot.answerCallbackQuery(callbackQuery.id, { text: '❌ Ошибка' });
        }
        return;
    }

    // Назад к списку заявок на предметы
    if (data === 'back_to_subject_requests') {
        await adminController.showPendingSubjectRequests(bot, chatId, 1);
        return bot.answerCallbackQuery(callbackQuery.id);
    }
    // Обработка выбора типа задачи
    if (data === 'task_type_personal' || data === 'task_type_group') {
        const isGroupTask = data === 'task_type_group';
        const user = await userController.getUser(userTelegramId);
        
        // Запускаем процесс добавления задачи с указанием типа
        await taskController.startAddTaskProcess(user, bot, chatId, isGroupTask);
        return bot.answerCallbackQuery(callbackQuery.id);
    }
    // Обработка удаления предмета
    if (data.startsWith('delete_subject_')) {
        const subjectId = parseInt(data.split('_').pop());
        
        try {
            
           
            
            // Обновляем список предметов
            const user = await userController.getUser(userTelegramId);
            await taskController.deleteSubject(user.id, subjectId);
            await bot.sendMessage(chatId, '✅ Предмет успешно удален!');
            await bot.deleteMessage(chatId, message.message_id);
            await taskController.startAddTaskProcess(user, bot, chatId, user.state?.isGroupTask || false);
            
        } catch (error) {
            console.error('❌ Ошибка при удалении предмета:', error);
            await bot.sendMessage(chatId, `❌ ${error.message}`);
        }
        return bot.answerCallbackQuery(callbackQuery.id);
    }
  }
  
  catch (error) {
    console.error('Error handling callback:', error);
    await bot.answerCallbackQuery(callbackQuery.id, { 
      text: '❌ Произошла ошибка. Попробуйте снова.' 
    });
  }
});

// Обработка команды для админ-панели
bot.onText(/\/admin/, async (msg) => {
  const chatId = msg.chat.id;
  const userTelegramId = msg.from.id;
  
  try {
    const user = await userController.getUser(userTelegramId);
    if (!user) return;

    const isAdmin = await adminController.isAdmin(user.id);
    if (!isAdmin) {
      await bot.sendMessage(chatId, '❌ У вас нет прав доступа к админ-панели.');
      return;
    }

    // Показываем список заявок на модерацию
    await bot.sendMessage(chatId, '👨‍💻 Панель администратора:', adminMenuKeyboard());
  } catch (error) {
    console.error('Error in /admin command:', error);
    bot.sendMessage(chatId, '❌ Произошла ошибка.');
  }
});

// Обработка текстовой кнопки "Панель администратора"
bot.on('message', async (msg) => {
  if (!msg.text || msg.text.startsWith('/')) return;

  const chatId = msg.chat.id;
  const userTelegramId = msg.from.id;
  const text = msg.text;

  const user = await userController.getUser(userTelegramId);
  if (!user) {
    console.error('❌ Пользователь не найден');
    return bot.sendMessage(chatId, '❌ Пользователь не найден. Отправьте /start');
  }
  console.log(`📨 Получено сообщение: "${text}" от ${userTelegramId}`);
  // Простая проверка что обработчик работает
  console.log('✅ Обработчик сообщений работает');
  try {
    // Отмена действия
    if (text === '❌ Отменить') {
      await userController.clearUserState(userTelegramId);
      const isAdmin = await adminController.isAdmin(user.id);
      const isCurator = await adminController.isCurator(user.id,user.currentGroupId);
      await bot.sendMessage(chatId, '❌ Действие отменено.', mainMenuKeyboard(isAdmin,isCurator));
      return;
    }
    
    if (text === '👨‍💻 Панель администратора') {
    console.log('🎯 Нажата кнопка админ-панели!');
    const isAdmin = await adminController.isAdmin(user.id);
    // После обработки "Панель администратора" добавь:
    
    if (!isAdmin) {
      await bot.sendMessage(chatId, '❌ У вас нет прав доступа к админ-панели.');
      return;
    }

    // Показываем список заявок на модерацию
    await bot.sendMessage(chatId, '👨‍💻 Панель администратора:', adminMenuKeyboard());
    return; // Важно: return чтобы выйти из обработки
  }
  if (text === '👥 Управление ролями') {
    console.log('🎯 Нажата кнопка "Управление ролями"');
    await adminController.showRoleManagementMenu(bot, chatId, user.id);
    return;
  } 
  if (text === '📋 Заявки на группы') {
        console.log('🎯 Показать заявки на модерацию');
        await groupController.sendPendingRequestsList(bot, chatId, page = 1)
        return;
    }

    if (text === '✅ Принятые заявки') {
        console.log('🎯 Показать принятые заявки');
        await groupController.sendApprovedRequestsList(bot, chatId, 1);
        return;
    }

    if (text === '🔙 Главное меню') {
        console.log('🎯 Возврат в главное меню');
        const isAdmin = await adminController.isAdmin(user.id);
        const isCurator = await adminController.isCurator(user.id,user.currentGroupId);
        await bot.sendMessage(chatId, '📋 Главное меню:', mainMenuKeyboard(isAdmin,isCurator));
        return;
    }
    if (text === '📋 Задачи') {
    console.log('🎯 Нажата кнопка "Задачи"');
    await bot.sendMessage(chatId, '📋 Панель задач:', tasksMenuKeyboard());
    return;
    }
    if (text === '➕ Добавить задачу') {
    await bot.sendMessage(chatId, '📋 Выберите тип задачи:', taskTypeKeyboard());
    return;
  }
    if (text === '📢 Рассылка группе') {
      console.log('🎯 Нажата кнопка "Рассылка группе"');
      
      // Проверяем права куратора
      const isCurator = await adminController.isCurator(user.id, user.currentGroupId);
      if (!isCurator) {
          await bot.sendMessage(chatId, '❌ У вас нет прав для рассылки!');
          return;
      }

      // Устанавливаем состояние для рассылки
      await userController.setUserState(userTelegramId, {
          action: 'sending_group_notification',
          step: 'waiting_for_message'
      });
      
      await bot.sendMessage(chatId, '💬 Введите сообщение для рассылки вашей группе:');
      return;
    }
    if (text === '📌 Мои задачи') {
      console.log('🎯 Нажата кнопка "Мои задачи"');
      
      try {
          const user = await userController.getUser(userTelegramId);
          if (!user || !user.currentGroupId) {
              await bot.sendMessage(chatId, '❌ Сначала выберите группу!');
              return;
          }

          // Показываем список задач
          await taskController.sendTasksList(bot, chatId, user.id, user.currentGroupId, 1);
      } catch (error) {
          console.error('❌ Ошибка при показе задач:', error);
          await bot.sendMessage(chatId, '❌ Ошибка при загрузке задач');
      }
      return;
    }

        // Обработка отметки выполнения задачи
    if (text === '✅ Отметить выполненной') {
        await userController.setUserState(userTelegramId, {
            action: 'marking_task',
            step: 'waiting_for_task_id'
        });
        await bot.sendMessage(chatId, '📝 Введите ID задачи для отметки выполнения:');
        return;
    }
    if (text === '📚 Заявки на предметы') {
    console.log('🎯 Нажата кнопка "Заявки на предметы"');
    await adminController.showPendingSubjectRequests(bot, chatId, 1);
    return;
    }
    if (text === '📚 Управление предметами') {
        await adminController.showSubjectManagementMenu(bot, chatId, user.id);
        return;
    }

    if (text === '🔙 Назад') {
        console.log('🎯 Возврат в главное меню');
        const isAdmin = await adminController.isAdmin(user.id);
        const isCurator = await adminController.isCurator(user.id,user.currentGroupId);
        await bot.sendMessage(chatId, '📋 Главное меню:', mainMenuKeyboard(isAdmin,isCurator));
        return;
    }
    // Обработка добавления новой группы
    if (user.state?.action === 'adding_group' && user.state?.step === 'waiting_for_group_name') {
      try {
        // Создаем заявку на новую группу
        await groupController.createGroupRequest(user.id, text);
        
        // Сбрасываем состояние пользователя
        await userController.clearUserState(userTelegramId);
        
        await bot.sendMessage(chatId, 
          '✅ Заявка на создание группы отправлена на модерацию!\nАдминистратор рассмотрит её в ближайшее время.',
          { reply_markup: { remove_keyboard: true } }
        );
        
        console.log(`📝 Новая заявка на группу: ${text} от пользователя ${user.firstName}`);
        
      } catch (error) {
        console.error('Error creating group request:', error);
        await bot.sendMessage(chatId, `❌ ${error.message}`);
      }
      return;
    }
    // Обработка добавления задачи (после выбора предмета и ввода данных)
  if (user.state?.action === 'adding_task') {
      if (user.state.step === 'waiting_for_title') {
          await userController.setUserState(userTelegramId, {
              ...user.state,
              step: 'waiting_for_description',
              title: text
          });
          await bot.sendMessage(chatId, '📄 Введите описание задачи:');
          return;
      }
      
      if (user.state.step === 'waiting_for_description') {
          await userController.setUserState(userTelegramId, {
              ...user.state,
              step: 'waiting_for_deadline',
              description: text
          });
          await bot.sendMessage(chatId, '📅 Введите дедлайн в формате ДД.ММ.ГГГГ:');
          return;
      }
      
      if (user.state.step === 'waiting_for_deadline') {
          try {
              // Парсим дату
              const deadline = new Date(text.split('.').reverse().join('-'));
              
              // Создаем задачу
              const task = await taskController.createTask({
                  title: user.state.title,
                  description: user.state.description,
                  deadline: deadline,
                  userId: user.id,
                  groupId: user.currentGroupId,
                  subjectId: user.state.subjectId,
                  isGroupTask: user.state.isGroupTask
              });

              // Обрабатываем в зависимости от типа задачи
              if (user.state.isGroupTask && task.status === 'pending') {
                  // Групповая задача на модерации
                  await taskController.notifyCuratorsAboutPendingTask(task, bot);
                  await bot.sendMessage(chatId, 
                      '✅ Задача отправлена на модерацию кураторам! Она появится у всех после одобрения.'
                  );
              } else if (user.state.isGroupTask && task.status === 'approved') {
                  // Групповая задача от куратора - сразу рассылаем
                  await taskController.distributeGroupTask(task, bot);
                  await bot.sendMessage(chatId, '✅ Групповая задача добавлена и разослана всем участникам!');
              } else {
                  // Личная задача
                  await bot.sendMessage(chatId, '✅ Личная задача успешно добавлена!');
              }
              
              await userController.clearUserState(userTelegramId);
              
          } catch (error) {
              console.error('❌ Ошибка при создании задачи:', error);
              await bot.sendMessage(chatId, `❌ Ошибка: ${error.message}`);
          }
          return;
      }
  }
    // Обработка добавления нового предмета
  if (user.state?.action === 'adding_subject' && user.state?.step === 'waiting_for_subject_name') {
      try {
          const subject = await taskController.handleNewSubjectRequest(user, text, bot, chatId);
          
          await userController.clearUserState(userTelegramId);
          
          if (subject.status === 'approved') {
            await bot.sendMessage(chatId, `✅ Предмет "${subject.subject.name}" добавлен!`, { // ← subject.subject.name
                reply_markup: { remove_keyboard: true }
            });
        } else {
            await bot.sendMessage(chatId, 
                `✅ Заявка на добавление предмета "${subject.request.name}" отправлена на модерацию!`, // ← subject.request.name
                { reply_markup: { remove_keyboard: true } }
            );
        }
          
          // Возвращаем к выбору предмета для задачи
          await taskController.startAddTaskProcess(user, bot, chatId);
          
      } catch (error) {
          console.error('Error adding subject:', error);
          await bot.sendMessage(chatId, `❌ ${error.message}`);
      }
      return;
  }

    // Обработка причины отклонения заявки
    if (user.state?.action === 'rejecting_request' && user.state?.step === 'waiting_for_reason') {
      const requestId = user.state.requestId;
      
      try {
        const request = await groupController.rejectGroupRequest(
          requestId, 
          user.id, 
          text
        );

        await bot.sendMessage(chatId, 
          `❌ Заявка на группу "${request.groupName}" отклонена.\nПричина: ${text}`,
          { reply_markup: { remove_keyboard: true } }
        );

        // Уведомляем пользователя
        await adminController.notifyUserAboutRequestStatus(
          request.userId, 
          `❌ Ваша заявка на группу "${request.groupName}" отклонена.\nПричина: ${text}`,
          bot
        );

        // Сбрасываем состояние
        await userController.clearUserState(userTelegramId);

        // Возвращаем админа в меню
        const isAdmin = await adminController.isAdmin(user.id);
        const isCurator = await adminController.isCurator(user.id,user.currentGroupId);
        await bot.sendMessage(chatId, '📋 Главное меню:', mainMenuKeyboard(isAdmin,isCurator));

      } catch (error) {
        console.error('Error rejecting request:', error);
        bot.sendMessage(chatId, '❌ Ошибка при отклонении заявки.');
      }
      return;
    }

  } catch (error) {
    console.error('Error handling message:', error);
    bot.sendMessage(chatId, '❌ Произошла ошибка. Попробуйте позже.');
  }
  // Обработка ввода ID задачи
  if (user.state?.action === 'marking_task' && user.state?.step === 'waiting_for_task_id') {
      const taskId = parseInt(text);
      
      if (isNaN(taskId)) {
          await bot.sendMessage(chatId, '❌ Введите корректный ID задачи (число)');
          return;
      }

      try {
          // Отмечаем задачу как выполненную
          const task = await taskController.markTaskCompleted(taskId);
          
          await userController.clearUserState(userTelegramId);
          await bot.sendMessage(chatId, 
              `✅ Задача "${task.title}" отмечена как выполненная!`,
              tasksMenuKeyboard()
          );
      } catch (error) {
          await bot.sendMessage(chatId, `❌ ${error.message}`);
      }
      return;
  }
  if (user.state?.action === 'sending_group_notification' && user.state?.step === 'waiting_for_message') {
      try {
          const message = text;
          
          // Отправляем рассылку только своей группе
          const sentCount = await adminController.sendGroupNotification(bot, user.currentGroupId, message);
          
          // Сбрасываем состояние
          await userController.clearUserState(userTelegramId);
          
          await bot.sendMessage(chatId, `✅ Сообщение отправлено ${sentCount} пользователям вашей группы!`);
          
      } catch (error) {
          console.error('Error sending notification:', error);
          await bot.sendMessage(chatId, '❌ Ошибка при отправке рассылки');
      }
      return;
  }
});
// Обработка ошибок бота
bot.on('error', (error) => {
  console.error('❌ Bot error:', error);
});

// Обработка завершения работы
process.on('SIGINT', async () => {
  console.log('🛑 Остановка бота...');
  await sequelize.close();
  process.exit(0);
});

// Запуск инициализации
initDatabase().then(() => {
  console.log('🚀 Бот готов к работе!');
});