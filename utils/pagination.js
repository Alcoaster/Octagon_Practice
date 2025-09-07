class Pagination {
    /**
     * Создает клавиатуру с пагинацией
     * @param {Array} items - Массив элементов для отображения
     * @param {number} currentPage - Текущая страница
     * @param {number} itemsPerPage - Количество элементов на странице
     * @param {string} prefix - Префикс для callback_data
     * @param {Function} itemFormatter - Функция для форматирования каждого элемента
     * @returns {Object} Объект с inline клавиатурой
     */
    static createPaginationKeyboard(items, currentPage, itemsPerPage, prefix, itemFormatter = null) {
      const totalPages = Math.ceil(items.length / itemsPerPage);
      const startIndex = (currentPage - 1) * itemsPerPage;
      const endIndex = startIndex + itemsPerPage;
      const currentItems = items.slice(startIndex, endIndex);

      // Создаем кнопки для элементов
      const buttons = currentItems.map(item => {
          const formattedItem = itemFormatter ? itemFormatter(item) : item;
          return [{
              text: formattedItem.text || formattedItem.name || formattedItem.toString(),
              callback_data: `${prefix}_${item.id}`
          }];
      });

      // Добавляем кнопки пагинации (если нужно)
      const paginationButtons = [];
      if (currentPage > 1) {
          paginationButtons.push({
              text: '◀️ Назад',
              callback_data: `${prefix}_page_${currentPage - 1}`
          });
      }
      if (currentPage < totalPages) {
          paginationButtons.push({
              text: 'Вперед ▶️',
              callback_data: `${prefix}_page_${currentPage + 1}`
          });
      }

      // ВАЖНО: Добавляем кнопки пагинации как отдельный ряд
      if (paginationButtons.length > 0) {
          buttons.push(paginationButtons); // ← Это должен быть МАССИВ кнопок
      }

      // Добавляем кнопку отмены
      buttons.push([{
          text: '❌ Отменить',
          callback_data: 'cancel_action'
      }]);

      console.log('📊 Клавиатура пагинации:', { // ← ДОБАВЬ ЛОГ ДЛЯ ДЕБАГА
          totalPages,
          currentPage, 
          itemsCount: items.length,
          paginationButtons,
          buttons
      });

      return {
          reply_markup: {
              inline_keyboard: buttons
          }
      };
  }
  
    /**
     * Обрабатывает callback пагинации
     * @param {string} callbackData - Данные callback
     * @param {string} prefix - Префикс для проверки
     * @returns {Object|null} Объект с действием и данными или null
     */
    static handlePaginationCallback(callbackData, prefix) {
      if (callbackData.startsWith(`${prefix}_page_`)) {
        const page = parseInt(callbackData.split('_').pop());
        return { action: 'page', data: page };
      }
      
      if (callbackData.startsWith(`${prefix}_`)) {
        const id = parseInt(callbackData.split('_').pop());
        return { action: 'select', data: id };
      }
  
      return null;
    }
  
    /**
     * Создает текстовое сообщение с информацией о пагинации
     * @param {string} title - Заголовок
     * @param {number} currentPage - Текущая страница
     * @param {number} totalPages - Всего страниц
     * @param {number} totalItems - Всего элементов
     * @returns {string} Текст сообщения
     */
    static createPaginationText(title, currentPage, totalPages, totalItems) {
      return `*${title}*\n\n` +
             `Страница: ${currentPage} из ${totalPages}\n` +
             `Всего элементов: ${totalItems}\n\n` +
             `Выберите нужный вариант:`;
    }
  }
  
module.exports = Pagination;